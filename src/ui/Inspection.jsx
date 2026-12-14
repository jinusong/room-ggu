import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Action, FilterButton } from '../design/components.jsx';
import { Icon } from './icons.js';
import * as store from '../app/store.js';
import { spaces } from '../data.js';
import { walkWorld } from '../app/walk.js';
import { gapStart } from '../app/walk-body.js';
import {
  fitLabel,
  gapLabel,
  gapTarget,
  passagePlan,
  matchPassage,
  marginText,
} from '../app/passages.js';
import { Openings } from './Openings.jsx';
import './inspection.css';

const close = () => store.inspectLayout(false);
const cm = (n) => Math.round(n * 100) / 100;

const trim = (name, limit) => (name.length <= limit ? name : name.slice(0, limit - 1) + '…');

function RoomMap({ plan, active, scale }) {
  const { room: r, items, gaps } = plan;
  const w = (r.x1 - r.x0) * scale,
    h = (r.z1 - r.z0) * scale;
  const X = (v) => (v - r.x0) * scale + (400 - w) / 2,
    Z = (v) => (v - r.z0) * scale + (266 - h) / 2;
  function band(g, selected) {
    const x = g.u === 'x' ? g.a.x1 : g.lo,
      z = g.u === 'z' ? g.a.z1 : g.lo;
    const width = (g.u === 'x' ? g.b.x0 - x : g.hi - g.lo) * scale;
    const depth = (g.u === 'z' ? g.b.z0 - z : g.hi - g.lo) * scale;
    const cx = X(x) + width / 2,
      cy = Z(z) + depth / 2;
    const label = g.cm + 'cm',
      tagW = label.length * 8 + 15;
    const tagX = Math.max(2, Math.min(398 - tagW, cx - tagW / 2));
    return (
      <g data-fit={g.kind} class={selected ? 'map-focus' : 'map-gap'}>
        <rect x={X(x)} y={Z(z)} width={width} height={depth} />
        {selected && (
          <>
            <path
              d={
                g.u === 'x'
                  ? 'M' + X(x) + ' ' + cy + 'h' + width
                  : 'M' + cx + ' ' + Z(z) + 'v' + depth
              }
            />
            <rect class="map-tag" x={tagX} y={cy - 12} width={tagW} height="24" rx="4" />
            <text class="map-tag-text" x={tagX + tagW / 2} y={cy + 5}>
              {label}
            </text>
          </>
        )}
      </g>
    );
  }
  return (
    <svg
      class="passage-map"
      role="img"
      viewBox="0 0 400 266"
      aria-label={
        r.name +
        ' 가구 배치' +
        (active ? ' · ' + gapLabel(active) + ' ' + active.cm + 'cm ' + active.label : '')
      }
    >
      <rect
        x={X(r.x0)}
        y={Z(r.z0)}
        width={w}
        height={h}
        fill="var(--rg-surface)"
        stroke="var(--rg-ink)"
        stroke-width="3"
      />
      {items.map((i) => {
        const width = (i.x1 - i.x0) * scale,
          height = (i.z1 - i.z0) * scale;
        const small = i.h < 0.2;
        const selected = i === active?.a || i === active?.b;
        const cx = (X(i.x0) + X(i.x1)) / 2,
          cy = (Z(i.z0) + Z(i.z1)) / 2;
        const dims = i.item.dims[0] + '×' + i.item.dims[2];
        const showDims = height > 44 && width > dims.length * 8 + 8;
        const label = i.name.replace(/^나의 /, '');
        return (
          <g
            key={i.id}
            class={'map-piece' + (selected ? ' selected' : '')}
            opacity={small ? 0.45 : 1}
          >
            <title>
              {i.name} {dims}cm
            </title>
            <rect x={X(i.x0)} y={Z(i.z0)} width={width} height={height} rx="2" />
            {width > 29 && height > 20 && (
              <text x={cx} y={cy + (showDims ? -3 : 5)}>
                {trim(label, Math.max(2, Math.floor((width - 5) / 12)))}
              </text>
            )}
            {showDims && (
              <text class="map-dims" x={cx} y={cy + 14}>
                {dims}
              </text>
            )}
          </g>
        );
      })}
      {gaps.filter((g) => g !== active).map((g) => band(g, false))}
      {active && band(active, true)}
    </svg>
  );
}
function mapScale({ room }) {
  return Math.min(368 / (room.x1 - room.x0), 232 / (room.z1 - room.z0));
}

function PassagePanel({ state, world, plan, selected, choose, mobile }) {
  const { body, gaps } = plan;
  const target = selected && gapTarget(selected);
  const canStart =
    target &&
    !mobile &&
    gapStart({ ...world, items: plan.items }, state.avatar.height, state.avatar, target);
  const settings = () => {
    close();
    store.openTool('avatar', { focusBody: true });
  };
  return (
    <>
      <div class="passage-grid">
        <div class="passage-drawing">
          <RoomMap plan={plan} active={selected} scale={mapScale(plan)} />
          <div class="fit-legend">
            {Object.entries(fitLabel).map(([kind, text]) => (
              <span key={kind} data-fit={kind}>
                {text}
              </span>
            ))}
          </div>
        </div>
        <section class="passage-detail" aria-label="가구 사이 간격">
          {selected ? (
            <>
              {gaps.length === 1 ? (
                <h3 class="gap-name">{gapLabel(selected)}</h3>
              ) : (
                <div class="gap-picker" role="group" aria-label="간격 선택">
                  {gaps.map((g, i) => (
                    <button
                      type="button"
                      key={i}
                      data-fit={g.kind}
                      aria-pressed={g === selected}
                      onClick={() => choose(i)}
                      title={gapLabel(g)}
                    >
                      <span>{gapLabel(g)}</span>
                      <b>{g.cm}cm</b>
                      <span class="sr-only">{g.label}</span>
                    </button>
                  ))}
                </div>
              )}
              <div aria-live="polite" class="gap-result">
                <p data-fit={selected.kind}>
                  {selected.cm}cm <strong>{selected.label}</strong>
                </p>
                <div>
                  정면 <span>{body.width}cm</span>
                  <b>{marginText(selected.cm, body.width)}</b>
                </div>
                <div>
                  옆면 <span>{body.depth}cm</span>
                  <b>{marginText(selected.cm, body.depth)}</b>
                </div>
              </div>
              {!mobile &&
                (canStart ? (
                  <Action
                    onClick={() => {
                      close();
                      store.startWalk({ gapTarget: target });
                    }}
                  >
                    <Icon name="footprints" size={17} />이 틈에서 걸어 보기
                  </Action>
                ) : (
                  <p class="fit-note">틈 앞에서 몸을 돌릴 자리가 없어요.</p>
                ))}
            </>
          ) : (
            <>
              <h3>잴 수 있는 간격이 없어요</h3>
              <p>높이 20cm 이상인 가구 두 개가 30cm 이상 마주 보고 있어야 해요.</p>
              <Action
                variant="secondary"
                onClick={() => {
                  close();
                  store.switchSpace(plan.room.roomId);
                  store.openTool('catalog');
                }}
              >
                가구 고르기
              </Action>
            </>
          )}
        </section>
      </div>
      <footer class="inspection-footer">
        <span>
          {state.avatar.shoulderCm ? '직접 입력' : '키 ' + state.avatar.height + 'cm 기준 추정'} ·
          어깨 {body.width}cm · 두께 {body.depth}cm
        </span>
        <Action variant="quiet" onClick={settings}>
          <Icon name="ruler" size={16} />내 체형 설정
        </Action>
      </footer>
      <p class="fit-note">
        가구 사이 폭만 비교해요. 입구와 모서리에서는 몸을 돌릴 공간이 더 필요해요.
      </p>
    </>
  );
}

function Change({ a, b, unit }) {
  const n = cm(b - a);
  return <strong>{n === 0 ? '같음' : (n > 0 ? '+' : '−') + Math.abs(n) + unit}</strong>;
}

function Compared({ label, plan, active, scale, children }) {
  return (
    <section class="compared">
      <header>
        <strong>{label}</strong>
        {children}
      </header>
      <RoomMap plan={plan} active={active} scale={scale} />
      <div class="compare-values">
        <span title={active && gapLabel(active)}>
          {active ? gapLabel(active) : '비교할 간격 없음'}
        </span>
        {active && (
          <b data-fit={active.kind}>
            {active.cm}cm · {active.label}
          </b>
        )}
      </div>
      <div class="compare-values">
        <span>빈 바닥</span>
        <b>{plan.area}㎡</b>
      </div>
    </section>
  );
}

function ComparePanel({ state, plan, selected, choose }) {
  const [a, setA] = useState(store.readComparison);
  const [ask, setAsk] = useState(null);
  const [roomId, setRoom] = useState(null);
  const rooms = a.state ? spaces(a.state) : [];
  const alike = rooms.filter((r) => r.name === plan.room.name);
  const room =
    rooms.find((r) => r.roomId === roomId) ||
    rooms.find((r) => r.roomId === plan.room.roomId) ||
    (alike.length === 1 ? alike[0] : rooms.find((r) => r.roomId === a.state?.roomId));
  const saved = room && passagePlan(walkWorld(a.state), room.roomId, state.avatar);
  const scale = saved ? Math.min(mapScale(plan), mapScale(saved)) : mapScale(plan);
  const match = saved && matchPassage(plan, saved, selected);
  function save(clear = false) {
    setA(store.saveComparison(clear));
    setAsk(null);
    setRoom(null);
  }
  return (
    <>
      {!saved ? (
        <div class="passage-grid">
          <RoomMap plan={plan} active={selected} scale={scale} />
          <section class="passage-detail">
            <h3>지금 배치를 A로 남길까요?</h3>
            <p>
              집 전체를 이 기기에 보관해요. 가구를 옮기거나 크기를 바꾼 뒤 다시 열면 새 배치가 B로
              보여요.
            </p>
            <Action onClick={() => save()}>현재 배치를 A로 저장</Action>
          </section>
        </div>
      ) : (
        <>
          <div class="compare-grid">
            <Compared
              label="A · 저장한 배치"
              plan={saved}
              active={match || saved.gaps[0]}
              scale={scale}
            >
              <select
                aria-label="A 공간"
                value={room.roomId}
                onChange={(e) => setRoom(e.currentTarget.value)}
              >
                {rooms.map((r) => (
                  <option key={r.roomId} value={r.roomId}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Compared>
            <Compared label="B · 현재 배치" plan={plan} active={selected} scale={scale}>
              {plan.gaps.length > 1 && (
                <select
                  aria-label="비교할 간격"
                  value={plan.gaps.indexOf(selected)}
                  onChange={(e) => choose(Number(e.currentTarget.value))}
                >
                  {plan.gaps.map((g, i) => (
                    <option key={i} value={i}>
                      {gapLabel(g)} · {g.cm}cm
                    </option>
                  ))}
                </select>
              )}
            </Compared>
          </div>
          <div class="compare-change" role="status">
            <span>
              {match ? (
                <>
                  A보다 통로 <Change a={match.cm} b={selected.cm} unit="cm" />
                </>
              ) : (
                '공통으로 잴 가구 쌍이 없어요'
              )}
            </span>
            {match && (
              <span>
                정면 {plan.body.width}cm 기준{' '}
                <b>
                  {marginText(match.cm, plan.body.width)} →{' '}
                  {marginText(selected.cm, plan.body.width)}
                </b>
              </span>
            )}
            <span>
              빈 바닥 <Change a={saved.area} b={plan.area} unit="㎡" />
            </span>
          </div>
          <footer class="inspection-footer compare-actions">
            {ask ? (
              <>
                <span>
                  {ask === 'replace'
                    ? '이전 A를 지우고 현재 집 전체로 바꿀까요?'
                    : ask === 'clear'
                      ? '저장한 A를 지울까요?'
                      : '집 전체를 A로 되돌릴까요? 실행 취소로 B를 복구할 수 있어요.'}
                </span>
                <Action variant="quiet" onClick={() => setAsk(null)}>
                  취소
                </Action>
                <Action
                  onClick={() =>
                    ask === 'restore' ? store.restoreComparison() : save(ask === 'clear')
                  }
                >
                  {ask === 'replace' ? 'A 덮어쓰기' : ask === 'clear' ? '저장본 삭제' : 'A 적용'}
                </Action>
              </>
            ) : (
              <>
                <Action variant="quiet" onClick={() => setAsk('clear')}>
                  A 삭제
                </Action>
                <Action variant="quiet" onClick={() => setAsk('replace')}>
                  A 다시 저장
                </Action>
                <Action variant="secondary" onClick={() => setAsk('restore')}>
                  A 불러오기
                </Action>
                <Action
                  onClick={() => {
                    close();
                    store.switchSpace(plan.room.roomId);
                  }}
                >
                  B 편집하기
                </Action>
              </>
            )}
          </footer>
        </>
      )}
      {a.note && (
        <p role="alert" class="fit-note">
          {a.note}
        </p>
      )}
    </>
  );
}

export function Inspection({ mobile }) {
  const { state } = store.app;
  const [roomId, setRoom] = useState(state.roomId);
  const [tab, setTab] = useState('통행 폭');
  const [index, choose] = useState(0);
  const ref = useRef(null);
  const rooms = spaces(state);
  const active = rooms.some((r) => r.roomId === roomId) ? roomId : state.roomId;
  const world = walkWorld(state);
  const plan = passagePlan(world, active, state.avatar);
  const selected = plan.gaps[index] || plan.gaps[0];
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class="inspection"
      aria-labelledby="inspection-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header class="inspection-head">
        <h2 id="inspection-title">배치 점검</h2>
        <select
          aria-label={tab === 'A/B 비교' ? 'B 공간' : '점검할 공간'}
          value={active}
          onChange={(e) => {
            setRoom(e.currentTarget.value);
            choose(0);
          }}
        >
          {rooms.map((r) => (
            <option key={r.roomId} value={r.roomId}>
              {tab === 'A/B 비교' ? 'B · ' : ''}
              {r.name}
            </option>
          ))}
        </select>
        <button class="icon-btn" aria-label="배치 점검 닫기" onClick={close}>
          <Icon name="x" size={20} />
        </button>
      </header>
      <div class="inspection-tabs" role="group" aria-label="점검 항목">
        {['통행 폭', '문·서랍', 'A/B 비교'].map((label) => (
          <FilterButton key={label} selected={tab === label} onClick={() => setTab(label)}>
            {label}
          </FilterButton>
        ))}
      </div>
      <div class="inspection-content" key={active + tab}>
        {tab === '통행 폭' ? (
          <PassagePanel {...{ state, world, plan, selected, choose, mobile }} />
        ) : tab === '문·서랍' ? (
          <Openings state={state} roomId={active} />
        ) : (
          <ComparePanel {...{ state, plan, selected, choose }} />
        )}
      </div>
    </dialog>
  );
}
