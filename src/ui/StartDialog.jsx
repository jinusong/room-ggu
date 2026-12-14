import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Action, Measure, Notice } from '../design/components.jsx';
import { Icon } from './icons.js';
import { app, applyStartPlan, closeStart } from '../app/store.js';
import { nearestStartItem, previewStartPlan } from '../app/ops.js';
import { walkWorld } from '../app/walk.js';
import { passagePlan } from '../app/passages.js';
import { josa } from '../app/text.js';
import { isComposingKey, parseStepperValue } from '../ui-input.js';
import { spaces, footprint } from '../data.js';
import { houseLayout } from '../house-geometry.js';
import {
  LH_PLANS,
  LH_SOURCE,
  ROOM_COUNT_PLANS,
  ROOMS_SOURCE,
  FURNITURE_OPTIONS,
  HOME_OPTIONS,
  HOME_OPTION_NOTE,
  pickById,
  FURNITURE_GROUPS,
  mirrorPlan,
} from '../app/start-plans.js';
import { nameFor, planSpec, estimateWidth, narrowParts } from '../app/plan-reader.js';

// 전체 가로를 어디서 얻었는지: 치수선에서 읽음(read), 방 넓이로 어림(estimate), 이름 없이 거칠게 어림(rough).
// 읽은 치수가 방 넓이 어림과 30% 넘게 다르면 세부 치수 하나를 전체로 잘못 읽은 경우가 많아 어림값을 넣는다
// (치수를 아는 공고 평면도 10장 중 4장이 이랬다. 맞게 읽은 4장은 어림과 8% 안에서 같았다).
function widthOf(measured, estimated) {
  const guess = estimated && {
    widthCm: String(estimated.cm),
    widthFrom: estimated.rough ? 'rough' : 'estimate',
    basis: estimated.basis,
    floor: estimated.floor,
    readCm: null,
  };
  if (measured) {
    const cm = Math.round(measured.mm / 10);
    if (guess && !estimated.rough && Math.abs(cm / estimated.cm - 1) > 0.3)
      return { ...guess, readCm: cm };
    return { widthCm: String(cm), widthFrom: 'read', basis: [], readCm: null };
  }
  return guess || { widthCm: '', widthFrom: null, basis: [], readCm: null };
}
import './start.css';

const PHOTO_SOURCE = '평면도 사진에서 읽은 크기';
const ROOM_NAMES = [
  '거실·침실',
  '거실',
  '침실',
  '주방',
  '현관',
  '욕실',
  '발코니',
  '드레스룸',
  '실외기실',
  '공간',
];
const PATHS = [
  { id: 'lh', label: '행복주택 평수' },
  { id: 'rooms', label: '방 개수로 만들기' },
  { id: 'photo', label: '평면도 사진' },
];

// 실제로 만들어질 집을 그린다. 벽·문·창은 편집기의 2D와 같은 계산(houseLayout)을 쓴다.
function PlanPreview({ state, label, placed, active }) {
  const layout = useMemo(() => houseLayout(state), [state]);
  const list = spaces(state);
  const pad = 0.4,
    x0 = Math.min(...layout.rooms.map((r) => r.bounds.left)) - pad,
    z0 = Math.min(...layout.rooms.map((r) => r.bounds.top)) - pad,
    w = Math.max(...layout.rooms.map((r) => r.bounds.right)) - x0 + pad,
    d = Math.max(...layout.rooms.map((r) => r.bounds.bottom)) - z0 + pad;
  const font = Math.max(w, d) * 0.032;
  return (
    <svg class="start-plan" viewBox={`${x0} ${z0} ${w} ${d}`} role="img" aria-label={label}>
      {layout.rooms.map((r) => (
        <rect
          key={r.roomId}
          class={
            ['bathroom', 'entry'].includes(r.room.type)
              ? 'is-tile'
              : r.name === '발코니'
                ? 'is-out'
                : ''
          }
          x={r.bounds.left}
          y={r.bounds.top}
          width={r.bounds.right - r.bounds.left}
          height={r.bounds.bottom - r.bounds.top}
        />
      ))}
      {list.flatMap((r) => {
        const at = layout.rooms.find((v) => v.roomId === r.roomId).position;
        return r.items.map((item) => {
          const f = footprint(item);
          const pick = placed.find((p) => p.itemId === item.id);
          return (
            <rect
              key={item.id}
              class={`start-item ${pick ? 'is-picked' : ''} ${pick && pick.pickId === active ? 'is-editing' : ''}`}
              x={at.x + item.x - f.w / 2}
              y={at.z + item.z - f.d / 2}
              width={f.w}
              height={f.d}
            />
          );
        });
      })}
      {layout.walls.map((wall, i) =>
        wall.axis === 'x' ? (
          <line
            key={i}
            class="start-wall"
            x1={wall.at}
            x2={wall.at}
            y1={wall.start}
            y2={wall.end}
          />
        ) : (
          <line
            key={i}
            class="start-wall"
            x1={wall.start}
            x2={wall.end}
            y1={wall.at}
            y2={wall.at}
          />
        ),
      )}
      {layout.windows.map((o, i) =>
        o.vertical ? (
          <line
            key={i}
            class="start-window"
            x1={o.x}
            x2={o.x}
            y1={o.z - o.width / 2}
            y2={o.z + o.width / 2}
          />
        ) : (
          <line
            key={i}
            class="start-window"
            x1={o.x - o.width / 2}
            x2={o.x + o.width / 2}
            y1={o.z}
            y2={o.z}
          />
        ),
      )}
      {layout.rooms.map((r) => {
        const cx = (r.bounds.left + r.bounds.right) / 2,
          cz = (r.bounds.top + r.bounds.bottom) / 2,
          small = r.room.w < 1.6 || r.room.d < 1.4;
        return (
          <g key={r.roomId} class="start-label">
            <text x={cx} y={cz - (small ? 0 : font * 0.55)} fontSize={font} textAnchor="middle">
              {r.name}
            </text>
            {!small && (
              <text
                x={cx}
                y={cz + font * 0.85}
                fontSize={font * 0.82}
                textAnchor="middle"
                class="is-dim"
              >
                {Number(r.room.w.toFixed(2))} × {Number(r.room.d.toFixed(2))} m
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function onChoiceKey(e, options, value, onChange) {
  if (isComposingKey(e)) return;
  const i = options.findIndex((option) => option.id === value);
  const next = ['ArrowRight', 'ArrowDown'].includes(e.key)
    ? (i + 1) % options.length
    : ['ArrowLeft', 'ArrowUp'].includes(e.key)
      ? (i + options.length - 1) % options.length
      : e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? options.length - 1
          : null;
  if (next === null) return;
  e.preventDefault();
  onChange(options[next].id);
  e.currentTarget.querySelectorAll('[role="radio"]')[next]?.focus();
}

function SizeOptions({ value, onChange }) {
  return (
    <div
      class="start-options is-sizes"
      role="radiogroup"
      aria-label="행복주택 주택형"
      onKeyDown={(e) => onChoiceKey(e, LH_PLANS, value, onChange)}
    >
      {LH_PLANS.map((p) => (
        <button
          type="button"
          role="radio"
          key={p.id}
          aria-checked={value === p.id}
          tabIndex={value === p.id ? 0 : -1}
          onClick={() => onChange(p.id)}
        >
          <strong>{p.size}형</strong>
          <span>{p.pyeong}</span>
          <small>{p.layout}</small>
        </button>
      ))}
    </div>
  );
}

function RoomOptions({ value, onChange }) {
  return (
    <div
      class="start-options is-rooms"
      role="radiogroup"
      aria-label="방 개수"
      onKeyDown={(e) => onChoiceKey(e, ROOM_COUNT_PLANS, value, onChange)}
    >
      {ROOM_COUNT_PLANS.map((p) => (
        <button
          type="button"
          role="radio"
          key={p.id}
          aria-checked={value === p.id}
          tabIndex={value === p.id ? 0 : -1}
          onClick={() => onChange(p.id)}
        >
          <strong>{p.label}</strong>
          <small>{p.rooms.map((r) => r.name).join(' · ')}</small>
        </button>
      ))}
    </div>
  );
}

function FurniturePicker({ picked, furniture, onChange, onSize }) {
  const toggle = (id) => {
    const group = Object.values(FURNITURE_GROUPS).find((g) => g.includes(id));
    if (picked.includes(id)) return onChange(picked.filter((p) => p !== id));
    // 침대 종류만 바꿨을 때 책상과의 배치 순서는 바꾸지 않는다.
    const other = picked.find((p) => group?.includes(p));
    onChange(other ? picked.map((p) => (p === other ? id : p)) : [...picked, id], id);
  };
  const button = (o) => {
    const edit = furniture.find((pick) => pick.id === o.id);
    const dims = edit?.dims || o.dims;
    return (
      <button
        type="button"
        key={o.id}
        aria-pressed={picked.includes(o.id)}
        onClick={() => toggle(o.id)}
      >
        {picked.includes(o.id) && <Icon name="check" size={14} />}
        {o.name}
        <small>
          {dims[0] ?? '–'}×{dims[2] ?? '–'}
        </small>
      </button>
    );
  };
  return (
    <fieldset class="start-furniture">
      <legend>같이 놓을 가구</legend>
      <div class="start-furniture-tools">
        <p>가로 × 깊이 (cm)</p>
        {picked.length > 0 && (
          <Action variant="quiet" class="start-size-jump" onClick={onSize}>
            치수 입력
            <Icon name="arrow-right" size={14} />
          </Action>
        )}
      </div>
      <div role="group" aria-label="가져갈 가구">
        {FURNITURE_OPTIONS.map(button)}
      </div>
      <h4 class="start-sub">이 집에 원래 있는 옵션</h4>
      <p>{HOME_OPTION_NOTE} 목록에 집 옵션으로 따로 표시해요.</p>
      <div role="group" aria-label="집 옵션">
        {HOME_OPTIONS.map(button)}
      </div>
    </fieldset>
  );
}

const AXES = [
  [0, '가로'],
  [2, '깊이'],
  [1, '높이'],
];
const reasonText = {
  oversize: '이 가구는 놓을 방보다 크거나 천장보다 높아요.',
  'no-spot': '이번 배치에선 빈자리를 찾지 못했어요.',
  'no-room': '이 가구를 놓을 방이 없어요. 공간 종류를 확인하세요.',
};

function measuredPick(id, raw = {}) {
  const base = pickById(id);
  const dims = base.dims.map((n, i) => {
    if (raw[i] == null) return n;
    const text = raw[i].trim();
    return /^\d+(?:[.,]\d)?$/.test(text) ? parseStepperValue(text, 1, 1500) : null;
  });
  const sources = dims.map((_, i) => (raw[i] == null ? '시작 가구 기본 크기' : '사용자 설정'));
  return { ...base, dims, sources };
}

function PickSize({ furniture, active, onSelect, raw = {}, onEdit, preview }) {
  const item = furniture.find((f) => f.id === active);
  const placement = preview?.placed?.find((p) => p.pickId === active);
  const nearest = placement && nearestStartItem(preview.state, placement);
  const gap =
    nearest &&
    passagePlan(walkWorld(preview.state), placement.roomId, app.state.avatar).gaps.find(
      (g) =>
        Math.abs(g.cm - nearest.cm) < 0.051 &&
        ((g.a.id === placement.itemId && g.b.name === nearest.name) ||
          (g.b.id === placement.itemId && g.a.name === nearest.name)),
    );
  const miss = preview?.missed?.find((p) => p.pickId === active);
  const [touched, setTouched] = useState(() => item.dims.map((n) => n === null));
  const invalid = AXES.filter(([i]) => item.dims[i] === null && touched[i]);
  const edited = AXES.filter(([i]) => raw[i] != null && item.dims[i] !== null);
  return (
    <section class="start-measure" aria-label="가구 치수">
      <div class="start-measure-line">
        <label>
          <span>가구 선택</span>
          <select value={active} onChange={(e) => onSelect(e.currentTarget.value)}>
            {furniture.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
                {f.origin === 'home' ? ' (집 옵션)' : ''}
                {f.dims.includes(null)
                  ? ' · 입력 확인'
                  : preview?.missed?.some((m) => m.pickId === f.id)
                    ? ' · 미배치'
                    : ''}
              </option>
            ))}
          </select>
        </label>
        {AXES.map(([i, label]) => {
          const bad = invalid.some(([axis]) => axis === i);
          return (
            <label key={i}>
              <span>{label} (cm)</span>
              <input
                inputMode="decimal"
                aria-label={`${item.name} ${label} (cm)`}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? 'start-size-error' : undefined}
                class={raw[i] != null && item.dims[i] !== null ? 'is-measured' : ''}
                value={raw[i] ?? item.dims[i]}
                onInput={(e) => onEdit({ ...raw, [i]: e.currentTarget.value })}
                onBlur={() => setTouched((prev) => ({ ...prev, [i]: true }))}
                onKeyDown={(e) => {
                  if (!isComposingKey(e) && e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </label>
          );
        })}
        <Action
          variant="quiet"
          aria-label={`${item.name} 기본 치수로 되돌리기`}
          onClick={() => {
            setTouched({});
            onEdit({});
          }}
        >
          <Icon name="rotate-ccw" size={16} />
          기본값
        </Action>
      </div>
      <div class="start-measure-note" role="status">
        {invalid.length ? (
          <span id="start-size-error" class="start-error">
            {invalid.map(([, label]) => label).join('·')}에 1~1500cm를 입력하세요. 소수점은 한
            자리까지 써요.
          </span>
        ) : miss ? (
          <span class="start-warn">{reasonText[miss.reason]}</span>
        ) : (
          <>
            {placement && <strong>{placement.room}에 배치</strong>}
            {nearest && (
              <span>
                도면상 {josa(nearest.name, '과/와')} 간격 약 {nearest.cm}cm
                {gap && (
                  <b class="start-gap" data-fit={gap.kind}>
                    {' '}
                    · {gap.label}
                  </b>
                )}
              </span>
            )}
            {edited.length ? (
              <Measure kind="recorded">
                직접 입력 · {edited.map(([, label]) => label).join('·')}
              </Measure>
            ) : (
              <Measure>기본 치수</Measure>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const basisText = (names) => names.slice(0, 3).join('·') + (names.length > 3 ? ' 등' : '');
const WIDTH_TAG = { read: '치수선에서 읽음', estimate: '방 넓이로 어림', rough: '거칠게 어림' };

function widthHelp(photo) {
  if (photo.widthFrom === 'read')
    return '도면 치수선에서 읽은 값이에요. 바깥 벽 중심 사이 길이가 맞는지 확인해 주세요.';
  if (['estimate', 'rough'].includes(photo.widthFrom) && photo.floor)
    return '방 넓이로 어림하니 집이 최저주거기준(1인 14㎡)보다 작게 나와 14㎡에 맞췄어요. 벽이 끊겨 방 둘이 하나로 읽혔을 수 있어요. 도면의 전체 치수를 확인해 고쳐 주세요.';
  if (photo.widthFrom === 'estimate' && photo.readCm)
    return `치수선에서 읽은 ${photo.readCm}cm는 방 넓이와 맞지 않아 세부 치수로 보고 ${basisText(photo.basis)} 넓이로 어림한 값을 넣었어요. 도면의 전체 치수를 확인해 고쳐 주세요.`;
  if (photo.widthFrom === 'estimate')
    return `도면에서 치수를 찾지 못해 ${basisText(photo.basis)} 넓이로 어림한 값이에요. 실제 가로를 알면 고쳐 주세요.`;
  if (photo.widthFrom === 'rough')
    return '방 이름을 읽지 못해 가장 큰 공간을 14㎡로 보고 어림했어요. 방 이름을 고르면 다시 어림해요. 실제 가로를 알면 고쳐 주세요.';
  if (photo.widthFrom === 'typed') return '넣은 값으로 모든 방 크기를 계산해요.';
  return '도면 아래·위의 전체 치수를 cm로 넣어 주세요. 이 값으로 모든 방 크기를 계산해요.';
}

// 평면도 사진: 고르기 → 읽는 중 → 결과(겹쳐 보기·방 이름·가로 치수) 또는 오류.
function PhotoPath({ photo, setPhoto, seq }) {
  const input = useRef(null);
  async function choose(file) {
    const id = ++seq.current;
    setPhoto({ status: 'loading', step: '사진을 여는 중' });
    try {
      const reader = await import('../app/plan-photo.js');
      const { canvas, url } = await reader.loadPlanImage(file);
      if (id !== seq.current) return;
      const shape = reader.readPlan(canvas);
      if (shape.error) {
        setPhoto({ status: 'error', url, error: shape.error });
        return;
      }
      setPhoto({
        status: 'reading',
        url,
        canvas,
        result: shape,
        rooms: shape.labeled,
        step: '방 이름과 치수를 읽는 중',
      });
      let lines = [];
      try {
        lines = await reader.readAllText(canvas, (status, progress) => {
          if (id !== seq.current) return;
          setPhoto((p) => ({
            ...p,
            step: /load|download|initializ/i.test(status)
              ? `글자 인식 준비 중 ${Math.round(progress * 100)}% · 처음 한 번 약 6MB를 받아요`
              : '방 이름과 치수를 읽는 중',
          }));
        });
      } catch {
        if (id !== seq.current) return;
        setPhoto((p) => ({
          ...p,
          status: 'done',
          ...widthOf(null, shape.estimated),
          textError: '글자를 읽지 못했어요. 방 이름을 고르고 전체 가로를 확인해 주세요.',
        }));
        return;
      }
      if (id !== seq.current) return;
      const full = reader.readPlan(canvas, lines);
      const result = full.error ? shape : full;
      if (!result.measured?.checked) {
        setPhoto((p) => ({
          ...p,
          result,
          rooms: result.labeled,
          step: '도면 치수를 다시 읽는 중',
        }));
        result.measured = await reader.readMeasure(canvas, result).catch(() => result.measured);
        if (id !== seq.current) return;
      }
      setPhoto({
        status: 'done',
        url,
        result,
        rooms: result.labeled,
        ...widthOf(result.measured, result.estimated),
      });
    } catch (e) {
      if (id !== seq.current) return;
      setPhoto({ status: 'error', error: e.message || '사진을 열지 못했어요.' });
    }
  }
  const { status, url, result, rooms = [] } = photo;
  const width = Number(photo.widthCm),
    widthOk = width >= 150 && width <= 1500,
    narrow = widthOk && result ? narrowParts(result, rooms, width) : new Map();
  return (
    <div class="start-photo">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (f) choose(f);
        }}
      />
      {status === 'empty' && (
        <div
          class="start-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const f = [...(e.dataTransfer?.files || [])].find((x) => /^image\//.test(x.type));
            if (f) choose(f);
          }}
        >
          <Icon name="image-plus" size={22} />
          <p>평면도 이미지를 여기에 놓거나 골라 주세요.</p>
          <Action variant="secondary" onClick={() => input.current?.click()}>
            평면도 사진 고르기
          </Action>
          <small>
            벽이 검게 칠해진 분양·임대 공고 평면도가 가장 잘 읽혀요. 사진은 이 기기에서만 읽고
            어디에도 보내지 않아요.
          </small>
        </div>
      )}
      {status !== 'empty' && (
        <div class="start-photo-head">
          <Action variant="quiet" onClick={() => input.current?.click()}>
            다른 사진 고르기
          </Action>
        </div>
      )}
      {(status === 'loading' || status === 'reading') && (
        <div class="start-reading">
          <p class="start-status" role="status">
            <span class="start-spinner" aria-hidden="true" />
            {photo.step}
          </p>
          {status === 'reading' && (
            <Action
              variant="secondary"
              onClick={() => {
                ++seq.current;
                setPhoto((p) => ({
                  ...p,
                  status: 'done',
                  ...widthOf(null, p.result.estimated),
                  textError: '글자 읽기를 건너뛰었어요. 방 이름과 전체 가로를 확인하세요.',
                }));
              }}
            >
              글자 읽기 건너뛰기
            </Action>
          )}
        </div>
      )}
      {status === 'error' && (
        <Notice role="alert" tone="danger">
          {photo.error} 행복주택 평수나 방 개수로 시작한 뒤 고칠 수도 있어요.
        </Notice>
      )}
      {photo.textError && <Notice role="status">{photo.textError}</Notice>}
      {(status === 'reading' || status === 'done') && result && (
        <>
          <label class="start-width">
            <span>도면의 전체 가로 (cm)</span>
            <span class="start-width-row">
              <input
                type="number"
                inputMode="numeric"
                min="150"
                max="1500"
                disabled={status === 'reading'}
                value={photo.widthCm || ''}
                aria-invalid={status === 'done' && !widthOk ? 'true' : undefined}
                aria-describedby="start-width-help"
                onInput={(e) =>
                  setPhoto((p) => ({ ...p, widthCm: e.currentTarget.value, widthFrom: 'typed' }))
                }
              />
              {WIDTH_TAG[photo.widthFrom] && (
                <span class={`start-width-tag is-${photo.widthFrom}`}>
                  {WIDTH_TAG[photo.widthFrom]}
                </span>
              )}
            </span>
            <small
              id="start-width-help"
              data-invalid={status === 'done' && !widthOk ? 'true' : undefined}
            >
              {status === 'done' && !widthOk && photo.widthCm
                ? '150~1500cm 사이로 넣어 주세요.'
                : widthHelp(photo)}
            </small>
          </label>
          <ol class="start-found" aria-label="찾은 공간">
            {rooms.map((r, i) => {
              // 50cm보다 좁은 조각은 벽 없이 이어진 옆 공간에 합치거나 넣지 않는다. 고를 수 없게 하고 이유를 적는다.
              const part = narrow.get(i),
                into = part && !part.drop ? rooms[part.into] : null;
              return (
                <li key={i} class={r.keep === false || part?.drop ? 'is-off' : ''}>
                  <span class="start-badge">{i + 1}</span>
                  <select
                    aria-label={`${i + 1}번 공간 이름`}
                    value={ROOM_NAMES.includes(r.name) ? r.name : '공간'}
                    disabled={status === 'reading'}
                    onChange={(e) => {
                      const name = e.currentTarget.value,
                        hit = nameFor(name) || { name, type: 'studio' };
                      setPhoto((p) => {
                        const next = p.rooms.map((x, j) =>
                          j === i ? { ...x, name, type: hit.type, read: true } : x,
                        );
                        // 어림한 가로는 고친 이름으로 다시 어림한다. 직접 넣은 값은 건드리지 않는다.
                        const again = ['estimate', 'rough'].includes(p.widthFrom)
                          ? { ...widthOf(null, estimateWidth(p.result, next)), readCm: p.readCm }
                          : {};
                        return { ...p, rooms: next, ...(again.widthCm ? again : {}) };
                      });
                    }}
                  >
                    {ROOM_NAMES.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={r.keep !== false && !part?.drop}
                      disabled={status === 'reading' || !!part}
                      onChange={(e) => {
                        const keep = e.currentTarget.checked;
                        setPhoto((p) => ({
                          ...p,
                          rooms: p.rooms.map((x, j) => (j === i ? { ...x, keep } : x)),
                        }));
                      }}
                    />
                    포함
                  </label>
                  {part ? (
                    <small>
                      {into
                        ? `50cm보다 좁아 ${part.into + 1}번 ${into.name}에 합쳐요`
                        : '50cm보다 좁아 넣지 않아요'}
                    </small>
                  ) : (
                    !r.read && <small>이름을 읽지 못했어요</small>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

function PhotoPreview({ photo }) {
  const { url, result, rooms = [] } = photo;
  const width = Number(photo.widthCm),
    narrow =
      result && width >= 150 && width <= 1500 ? narrowParts(result, rooms, width) : new Map(),
    off = (r, i) => r.keep === false || narrow.get(i)?.drop;
  if (!url)
    return (
      <div class="start-empty-preview">
        <Icon name="image" size={28} />
        <p>사진을 고르면 찾은 방을 사진 위에 번호로 겹쳐 보여 드려요.</p>
      </div>
    );
  return (
    <div class="start-photo-preview">
      <img src={url} alt="올린 평면도" />
      {result && (
        <svg viewBox={`0 0 ${result.width} ${result.height}`} aria-hidden="true">
          {rooms.map((r, i) => (
            <g key={i} class={off(r, i) ? 'is-off' : ''}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} />
              <circle cx={r.x + 14} cy={r.y + 14} r="11" />
              <text x={r.x + 14} y={r.y + 14} textAnchor="middle" dominantBaseline="central">
                {i + 1}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

export function StartDialog() {
  const ref = useRef(null);
  const photoSeq = useRef(0);
  const [path, setPath] = useState('lh');
  const [size, setSize] = useState('lh-16');
  const [mirror, setMirror] = useState(false);
  const [count, setCount] = useState('rooms-0');
  const [picked, setPicked] = useState([]);
  const [editing, setEditing] = useState(null);
  const [edits, setEdits] = useState({});
  const [photo, setPhoto] = useState({ status: 'empty' });
  const [error, setError] = useState('');
  const current = spaces(app.state);
  const itemCount = current.reduce((n, r) => n + r.items.length, 0);
  const active = picked.includes(editing) ? editing : picked.at(-1);
  const furniture = useMemo(() => picked.map((id) => measuredPick(id, edits[id])), [picked, edits]);
  const invalid = furniture.find((item) => item.dims.includes(null));

  // 고른 경로의 시작 구조. 사진은 가로 치수가 있어야 만든다.
  const choice = useMemo(() => {
    if (path === 'lh') {
      const base = LH_PLANS.find((p) => p.id === size);
      return {
        spec: mirror ? mirrorPlan(base) : base,
        source: LH_SOURCE,
        title: `행복주택 ${base.size}형 · 전용 ${base.size}㎡ ${base.pyeong}${mirror ? ' · 좌우 반전' : ''}`,
        message: `행복주택 ${base.size}형 대표 구조로 시작했어요. 실제 세대와 폭·욕실 위치가 다를 수 있으니 방과 문을 고쳐 맞춰 주세요.`,
      };
    }
    if (path === 'rooms') {
      const plan = ROOM_COUNT_PLANS.find((p) => p.id === count);
      return {
        spec: plan,
        source: ROOMS_SOURCE,
        title: plan.label,
        message: `${plan.label} 기본 배치로 시작했어요. 방 크기와 위치를 내 집에 맞게 고쳐 주세요.`,
      };
    }
    const width = Number(photo.widthCm);
    if (photo.status !== 'done' && photo.status !== 'reading')
      return { wait: '평면도 사진을 먼저 골라 주세요.' };
    if (!(width >= 150 && width <= 1500))
      return { wait: '도면의 전체 가로를 150~1500cm로 넣어 주세요.' };
    const spec = planSpec(photo.result, photo.rooms, width);
    if (!spec.rooms.length) return { wait: '포함할 공간을 하나 이상 남겨 주세요.' };
    return {
      spec,
      source: PHOTO_SOURCE,
      title: '평면도 사진에서 읽은 구조',
      message: `평면도 사진에서 공간 ${spec.rooms.length}개를 읽어 시작했어요.${spec.guessed ? ` 문 ${spec.guessed}개는 사진에서 찾지 못해 맞닿은 벽에 어림해 두었어요.` : ''} 자동으로 읽은 초안이라 방 크기·문 위치를 사진과 비교해 고쳐 주세요.`,
    };
  }, [path, size, mirror, count, photo]);

  const preview = useMemo(() => {
    if (!choice.spec || invalid) return null;
    try {
      return previewStartPlan(
        choice.spec,
        { source: choice.source, furniture },
        FURNITURE_GROUPS.bed.map((id) => measuredPick(id, edits[id])),
      );
    } catch (e) {
      return { error: e.message };
    }
  }, [choice, furniture, edits]);
  const alternative = preview?.alternative;
  const selectSize = (id) => {
    setEditing(id);
    requestAnimationFrame(() => ref.current?.querySelector('.start-measure select')?.focus());
  };

  useLayoutEffect(() => {
    const before = document.activeElement;
    const background = [...document.querySelectorAll('.studio-bar,.stage,.sheet')].map((node) => [
      node,
      node.inert,
    ]);
    for (const [node] of background) node.inert = true;
    ref.current
      ?.querySelector('[role="tab"][aria-selected="true"]')
      ?.focus({ preventScroll: true });
    return () => {
      for (const [node, inert] of background) node.inert = inert;
      if (before && before !== document.body && before.isConnected)
        before.focus?.({ preventScroll: true });
    };
  }, []);
  // 첫 화면이 그려지기 전, 초점이 들어온 직후의 Esc와 Tab도 받는다.
  useLayoutEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !isComposingKey(e)) {
        e.stopPropagation();
        closeStart();
      }
      if (e.key === 'Tab' && ref.current) {
        const list = [
          ...ref.current.querySelectorAll(
            'button,select,input:not([hidden]),summary,[tabindex="0"]',
          ),
        ].filter((el) => el.offsetParent !== null && !el.disabled && el.tabIndex >= 0);
        const i = list.indexOf(document.activeElement);
        if (e.shiftKey ? i <= 0 : i === list.length - 1) {
          e.preventDefault();
          list[e.shiftKey ? list.length - 1 : 0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  const onTabKey = (e) => {
    if (isComposingKey(e)) return;
    const i = PATHS.findIndex((p) => p.id === path);
    const next =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? PATHS.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    const id = PATHS[(next + PATHS.length) % PATHS.length].id;
    setPath(id);
    ref.current?.querySelector(`#start-tab-${id}`)?.focus();
  };

  const placed = preview?.state ? spaces(preview.state).length : 0;
  return (
    <div class="start-scrim" onPointerDown={(e) => e.target === e.currentTarget && closeStart()}>
      <div
        ref={ref}
        class="start-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-title"
      >
        <header class="start-head">
          <div>
            <h2 id="start-title">어떻게 시작할까요?</h2>
            <p>집 구조와 가구를 고르면 내 가구가 어디에 놓이는지 미리 볼 수 있어요.</p>
          </div>
          <button type="button" class="icon-btn" aria-label="닫기" onClick={closeStart}>
            <Icon name="x" size={18} />
          </button>
        </header>
        <div class="start-tabs" role="tablist" aria-label="시작 방법" onKeyDown={onTabKey}>
          {PATHS.map((p) => (
            <button
              type="button"
              role="tab"
              id={`start-tab-${p.id}`}
              key={p.id}
              aria-selected={path === p.id}
              aria-controls="start-panel"
              tabIndex={path === p.id ? 0 : -1}
              onClick={() => setPath(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div class="start-body">
          <div
            class="start-left"
            id="start-panel"
            role="tabpanel"
            tabIndex={-1}
            aria-labelledby={`start-tab-${path}`}
          >
            {path === 'lh' && (
              <>
                <SizeOptions value={size} onChange={setSize} />
                <label class="start-check">
                  <input
                    type="checkbox"
                    checked={mirror}
                    onChange={(e) => setMirror(e.currentTarget.checked)}
                  />
                  좌우 반전
                </label>
                <details class="start-source">
                  <summary>대표 구조 · 실제 세대와 다를 수 있어요</summary>
                  <p class="start-note">
                    2026년 12월 LH 행복주택 공고 평면도의 치수를 모아 만들었어요. 숫자는
                    전용면적(㎡)이고 실제 세대와 폭·욕실 위치가 다를 수 있어요.
                  </p>
                </details>
              </>
            )}
            {path === 'rooms' && (
              <>
                <RoomOptions value={count} onChange={setCount} />
                <p class="start-note">
                  흔한 크기로 방을 붙여 둔 기본 배치예요. 방 크기와 위치는 시작한 뒤 고쳐 주세요.
                </p>
              </>
            )}
            {path === 'photo' && <PhotoPath photo={photo} setPhoto={setPhoto} seq={photoSeq} />}
            <FurniturePicker
              picked={picked}
              furniture={furniture}
              onSize={() => {
                const measure = ref.current?.querySelector('.start-measure');
                measure?.scrollIntoView({ block: 'nearest' });
                measure?.querySelector('input')?.focus({ preventScroll: true });
              }}
              onChange={(next, added) => {
                setPicked(next);
                if (added) setEditing(added);
              }}
            />
          </div>
          <div class="start-right">
            <div class={`start-preview ${path === 'photo' ? 'is-photo' : ''}`}>
              {path === 'photo' && <PhotoPreview photo={photo} />}
              {preview?.state && (
                <figure>
                  <PlanPreview
                    state={preview.state}
                    placed={preview.placed}
                    active={active}
                    label={`${choice.title} 미리보기, 공간 ${placed}개`}
                  />
                  <figcaption aria-live="polite">
                    <strong>{choice.title}</strong>
                    <span>
                      공간 {placed}개
                      {picked.length > 0 &&
                        ` · 가구 ${preview.placed.length}개 / ${picked.length}개 배치`}
                    </span>
                  </figcaption>
                </figure>
              )}
              {preview?.error && (
                <Notice role="alert" tone="danger">
                  이 구조로는 만들 수 없어요: {preview.error}
                </Notice>
              )}
              {invalid && (
                <div class="start-invalid">
                  {invalid.name} 치수를 입력하면 미리보기가 다시 나타나요.
                  {invalid.id !== active && (
                    <Action variant="secondary" onClick={() => selectSize(invalid.id)}>
                      {invalid.name} 치수 고치기
                    </Action>
                  )}
                </div>
              )}
            </div>
            {active && (
              <PickSize
                key={active}
                active={active}
                furniture={furniture}
                raw={edits[active]}
                onSelect={selectSize}
                preview={preview}
                onEdit={(values) => setEdits((prev) => ({ ...prev, [active]: values }))}
              />
            )}
          </div>
        </div>
        <footer class="start-foot">
          {error && (
            <Notice role="alert" tone="danger">
              {error}
            </Notice>
          )}
          <div class="start-result">
            <p role="status">
              {!!preview?.unplaced?.length && (
                <strong class="start-warn">
                  <Icon name="triangle-alert" size={16} />
                  이번 배치에서 빠져요 · {preview.unplaced.join(', ')}
                </strong>
              )}
              {choice.wait ||
                (invalid
                  ? `${invalid.name} 치수를 확인하세요.`
                  : `지금 배치(공간 ${current.length}개, 가구 ${itemCount}개)를 바꿔요. 실행 취소로 되돌릴 수 있어요.`)}
            </p>
            {alternative && (
              <Action
                variant="secondary"
                class="start-swap"
                onClick={() => {
                  setPicked(picked.map((id) => (id === alternative.from ? alternative.to.id : id)));
                  selectSize(alternative.to.id);
                }}
              >
                {alternative.to.name}({alternative.to.dims[0]}×{alternative.to.dims[2]}cm)로 바꿔
                모두 놓기
                <Icon name="arrow-right" size={16} />
              </Action>
            )}
          </div>
          <Action variant="secondary" onClick={closeStart}>
            지금 방 그대로 두기
          </Action>
          <Action
            disabled={!preview?.state}
            onClick={() => {
              const r = applyStartPlan(choice.spec, {
                source: choice.source,
                furniture,
                message: choice.message,
              });
              if (r.error) setError(r.error);
            }}
          >
            이 구조로 시작
          </Action>
        </footer>
      </div>
    </div>
  );
}
