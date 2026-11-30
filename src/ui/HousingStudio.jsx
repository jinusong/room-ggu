import { useEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { COLORS, footprint } from '../data.js';
import {
  COMPLEX,
  NOTICE,
  CHECKED,
  HOUSING_PLANS,
  FURNITURE,
  STORAGE_PREFIX,
} from '../app/housing-plans.js';
import {
  addHousingItem,
  nearestHousingSpot,
  housingRoom,
  placementIssue,
  restoreHousingItems,
} from '../app/housing-layout.js';
import { Icon } from './icons.js';
import { HousingPlan } from './HousingPlan.jsx';
import '../styles/housing.css';

const lastTypeKey = STORAGE_PREFIX + 'last';
function readPlan(plan) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + plan.type);
    return { items: restoreHousingItems(plan, raw), raw, saved: true };
  } catch {
    return { items: [], raw: null, saved: false };
  }
}
function initialType() {
  try {
    return (
      HOUSING_PLANS.find((p) => p.type === localStorage.getItem(lastTypeKey)) || HOUSING_PLANS[0]
    );
  } catch {
    return HOUSING_PLANS[0];
  }
}

function FurnitureForm({ onAdd }) {
  const [type, setType] = useState('bed');
  const [width, setWidth] = useState(100);
  const [depth, setDepth] = useState(200);
  function choose(next) {
    setType(next);
    const [w, , d] = TYPES[next].presets[0].dims;
    setWidth(w);
    setDepth(d);
  }
  return (
    <form
      class="hp-form"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(type, Number(width), Number(depth));
      }}
    >
      <h2>가져갈 가구</h2>
      <label class="hp-field">
        가구 종류
        <select id="hp-furniture-kind" value={type} onChange={(e) => choose(e.currentTarget.value)}>
          {FURNITURE.map((key) => (
            <option key={key} value={key}>
              {TYPES[key].name}
            </option>
          ))}
        </select>
      </label>
      <div class="hp-pair">
        {[
          ['가로', width, setWidth],
          ['깊이', depth, setDepth],
        ].map(([label, value, change]) => (
          <label class="hp-field" key={label}>
            {label}
            <span class="hp-input">
              <input
                aria-label={label + ' (cm)'}
                type="number"
                inputMode="decimal"
                min="1"
                max="1500"
                step=".1"
                required
                value={value}
                onInput={(e) => change(e.currentTarget.value)}
              />
              <span>cm</span>
            </span>
          </label>
        ))}
      </div>
      <p class="hp-note">기본 치수를 내 가구 크기로 바꿔 보세요.</p>
      <button class="hp-primary" type="submit">
        <Icon name="plus" size={18} />
        평면도에 놓기
      </button>
    </form>
  );
}

function ItemControls({ item, plan, onChange, onDelete }) {
  const { room } = housingRoom(plan),
    f = footprint(item);
  const cm = (m) => Math.max(0, Math.round(m * 100));
  return (
    <div class="hp-inspector">
      <div>
        <strong>{TYPES[item.type].name}</strong>
        <span class="hp-item-size">
          {item.dims[0]} × {item.dims[2]} cm
        </span>
      </div>
      <div class="hp-actions">
        <button onClick={() => onChange({ ...item, angle: (item.angle + 90) % 360 })}>
          <Icon name="rotate-cw" size={16} />
          90° 회전
        </button>
        <label class="hp-color">
          색상
          <select
            aria-label="가구 색상"
            value={item.color}
            onChange={(e) => onChange({ ...item, color: e.currentTarget.value })}
          >
            {['오크', '아이보리', '세이지', '테라코타', '블루그레이', '차콜'].map((label, i) => (
              <option key={i} value={COLORS[i]}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button aria-label="선택한 가구 삭제" onClick={onDelete}>
          <Icon name="trash-2" size={16} />
        </button>
      </div>
      <p class="hp-note">
        거실·침실 좌우 경계까지 약 {cm(room.w / 2 + item.x - f.w / 2)} cm ·{' '}
        {cm(room.w / 2 - item.x - f.w / 2)} cm
      </p>
    </div>
  );
}

export function HousingStudio() {
  const [plan, setPlan] = useState(initialType);
  const [records, setRecords] = useState(() =>
    Object.fromEntries(HOUSING_PLANS.map((p) => [p.type, readPlan(p)])),
  );
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [isError, setError] = useState(false);
  const board = useRef(null);
  const { items, saved } = records[plan.type];
  const item = items.find((i) => i.id === selected);
  const announce = (msg, error = false) => {
    setMessage(msg);
    setError(error);
  };
  function updateRecord(key, record) {
    setRecords((prev) => ({ ...prev, [key]: record }));
  }
  useEffect(() => {
    const sync = (e) => {
      if (e.storageArea !== window.localStorage) return;
      for (const p of HOUSING_PLANS) {
        if (e.key === null || e.key === STORAGE_PREFIX + p.type) updateRecord(p.type, readPlan(p));
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function choose(next) {
    setPlan(next);
    setSelected(null);
    announce('');
    try {
      localStorage.setItem(lastTypeKey, next.type);
    } catch {}
  }
  function commit(next) {
    const key = STORAGE_PREFIX + plan.type,
      raw = JSON.stringify(next);
    let persisted = saved;
    if (saved) {
      try {
        if (localStorage.getItem(key) !== records[plan.type].raw) {
          updateRecord(plan.type, readPlan(plan));
          setSelected(null);
          announce('다른 창에서 저장한 배치를 불러왔어요. 다시 시도해 주세요.', true);
          return false;
        }
        localStorage.setItem(key, raw);
      } catch {
        persisted = false;
      }
    }
    updateRecord(plan.type, { items: next, raw, saved: persisted });
    return true;
  }
  function add(type, width, depth) {
    try {
      const next = addHousingItem(plan, items, type, width, depth);
      if (!commit([...items, next])) return;
      setSelected(next.id);
      announce(TYPES[type].name + ' 배치를 마쳤어요. 도면에서 끌어 자리를 바꿔 보세요.');
      board.current?.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      announce(e.message, true);
    }
  }
  function change(next) {
    const current = items.find((i) => i.id === next.id);
    if (!current) return;
    const rotated = next.angle !== current.angle;
    if (rotated) {
      const fit = nearestHousingSpot(plan, items, next);
      if (!fit) {
        announce('이 방향으로 돌릴 빈자리가 없어요.', true);
        return;
      }
      next = fit;
    }
    const issue = placementIssue(plan, items, next);
    if (issue) {
      announce(issue + ' 원래 자리에 두었어요.', true);
      return;
    }
    if (commit(items.map((i) => (i.id === next.id ? next : i))))
      announce(rotated ? '가장 가까운 빈자리에서 90° 돌렸어요.' : '배치를 반영했어요.');
  }
  function remove() {
    if (commit(items.filter((i) => i.id !== selected))) {
      setSelected(null);
      announce('선택한 가구를 뺐어요.');
    }
  }
  return (
    <div class="hp-app">
      <header class="hp-top">
        <div class="hp-top-inner">
          <div class="hp-brand">
            <img src="./room-ggu-icon.png" alt="" width="35" height="35" />
            <strong>룸꾸</strong>
            <span>입주 전 가구 배치</span>
          </div>
          <a class="hp-legacy" href="?editor=free">
            자유 편집기
            <Icon name="arrow-right" size={15} />
          </a>
        </div>
      </header>
      <main class="hp-work">
        <section class="hp-setup">
          <h1>
            내 가구, 이 방에 <br />
            들어갈까?
          </h1>
          <p class="hp-intro">혼자 입주할 행복주택을 고르고, 가져갈 가구를 도면에 놓아 보세요.</p>
          <h2>입주할 집</h2>
          <div class="hp-complex">
            <Icon name="house" size={19} />
            <div>
              <strong>{COMPLEX}</strong>
              <small>행복주택 · 경기 과천시</small>
            </div>
          </div>
          <fieldset class="hp-types">
            <legend>주택형 · 전용면적</legend>
            {HOUSING_PLANS.map((p) => (
              <label class={p.type === plan.type ? 'active' : ''} key={p.type}>
                <input
                  type="radio"
                  name="housing-type"
                  checked={p.type === plan.type}
                  onChange={() => choose(p)}
                />
                <strong>{p.type}</strong>
                <span>{p.area} m²</span>
              </label>
            ))}
          </fieldset>
          <a class="hp-jump" href="#hp-furniture-kind">
            가구 치수 입력 ↓
          </a>
        </section>
        <section class="hp-board" aria-labelledby="hp-board-title" ref={board}>
          <div class="hp-board-head">
            <div>
              <span>{COMPLEX}</span>
              <h2 id="hp-board-title">{plan.type} 평면도</h2>
            </div>
            <div class="hp-area">
              <strong>{plan.area}</strong>
              <span>m² 전용</span>
            </div>
          </div>
          <HousingPlan
            key={plan.type}
            plan={plan}
            items={items}
            selected={selected}
            onSelect={setSelected}
            onMove={change}
            onMessage={announce}
          />
          <div class="hp-board-foot">
            <span>
              <i class="hp-swatch" />
              고정 구조
            </span>
            <span>
              <i class="hp-swatch move" />
              가구 배치 공간
            </span>
            <span class="hp-source-note">단위 cm</span>
          </div>
          <aside class="hp-sources">
            <p>
              LH 평면도를 옮겨 그렸어요. 바깥 치수선은 원 도면 표기이며, 벽 두께·설비 위치·실내 여유
              폭은 추정값이에요.
            </p>
            <div>
              <a href={plan.drawing} target="_blank" rel="noreferrer">
                LH 원본 평면도 ↗
              </a>
              <a href={NOTICE} target="_blank" rel="noreferrer">
                모집공고 ↗
              </a>
              <span>{CHECKED} 확인</span>
            </div>
          </aside>
        </section>
        <section class="hp-tools">
          <FurnitureForm onAdd={add} />
          <div role="status" class={'hp-message' + (isError ? ' hp-error' : '')}>
            {message}
          </div>
          <div class="hp-list-title">
            <h2>
              놓은 가구 <span>{items.length}</span>
            </h2>
          </div>
          {items.length ? (
            <>
              <div class="hp-inventory" aria-label="놓은 가구 목록">
                {items.map((i, n) => (
                  <button
                    key={i.id}
                    aria-pressed={selected === i.id}
                    onClick={() => setSelected(i.id)}
                  >
                    {TYPES[i.type].name} {n + 1}
                  </button>
                ))}
              </div>
              {item && <ItemControls item={item} plan={plan} onChange={change} onDelete={remove} />}
              <p class="hp-note">
                도면에서 가구를 끌어 옮기세요. 키보드로는 가구에 초점을 두고 방향키를 누르세요.
              </p>
            </>
          ) : (
            <p class="hp-note">가구를 놓으면 여기에서 색과 방향을 바꿔요.</p>
          )}
          <p class={'hp-storage' + (!saved ? ' hp-error' : '')}>
            {saved
              ? '주택형마다 이 브라우저에 자동 저장해요.'
              : '브라우저 저장소를 쓸 수 없어 이번 배치는 화면에만 보관해요.'}
          </p>
          <a class="hp-check-link" href="?tool=housing">
            SH 행복주택 자가진단 · 지난 공고 예시 ↗
          </a>
        </section>
      </main>
    </div>
  );
}
