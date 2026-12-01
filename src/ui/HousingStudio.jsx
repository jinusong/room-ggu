import { useEffect, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { COLORS } from '../data.js';
import { COMPLEX, NOTICE, CHECKED, HOUSING_PLANS, STORAGE_PREFIX } from '../app/housing-plans.js';
import {
  addHousingItem,
  horizontalClearances,
  nearestHousingSpot,
  placementIssue,
  restoreHousingItems,
} from '../app/housing-layout.js';
import { Icon } from './icons.js';
import { HousingPlan } from './HousingPlan.jsx';
import { HousingLibrary, StudioDialog, furnitureDraft } from './HousingLibrary.jsx';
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

function ItemControls({ item, items, plan, onChange, onDelete }) {
  const gaps = horizontalClearances(plan, items, item);
  return (
    <div class="hp-inspector" aria-label="선택한 가구">
      <div class="hp-selection">
        <img src={'./housing-furniture/' + item.type + '.webp'} alt="" width="52" height="42" />
        <span>
          <strong>{TYPES[item.type].name}</strong>
          <small>
            {item.dims[0]} × {item.dims[2]} cm
          </small>
        </span>
      </div>
      <div class="hp-clearance">
        <span>옆에 남는 폭 · 추정</span>
        <strong>
          왼쪽 {gaps[0].cm} · 오른쪽 {gaps[1].cm} cm
        </strong>
      </div>
      <div class="hp-actions">
        <button
          onClick={() => onChange({ ...item, angle: (item.angle + 90) % 360 })}
          aria-label="90° 회전"
        >
          <Icon name="rotate-cw" size={17} />
          <span>회전</span>
        </button>
        <label class="hp-color" title="가구 색상">
          <i style={{ backgroundColor: item.color }} />
          <span>색상</span>
          <select
            aria-label="가구 색상"
            value={item.color}
            onChange={(e) => onChange({ ...item, color: e.currentTarget.value })}
          >
            {['오크', '아이보리', '세이지', '테라코타', '블루그레이', '차콜'].map((name, i) => (
              <option value={COLORS[i]} key={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button aria-label="선택한 가구 삭제" title="삭제" onClick={onDelete}>
          <Icon name="trash-2" size={17} />
        </button>
      </div>
    </div>
  );
}

const compactQuery = '(max-width: 740px)';
export function HousingStudio() {
  const [plan, setPlan] = useState(initialType);
  const [records, setRecords] = useState(() =>
    Object.fromEntries(HOUSING_PLANS.map((p) => [p.type, readPlan(p)])),
  );
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [isError, setError] = useState(false);
  const [draft, setDraft] = useState(furnitureDraft);
  const [tab, setTab] = useState('add');
  const [popup, setPopup] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [compact, setCompact] = useState(() => matchMedia(compactQuery).matches);
  useEffect(() => {
    const media = matchMedia(compactQuery);
    const resize = () => {
      setCompact(media.matches);
      if (!media.matches) setPopup((p) => (p === 'library' ? null : p));
    };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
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
    setZoomed(false);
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
      if (compact && !items.length) setZoomed(true);
      announce(TYPES[type].name + ' 배치를 마쳤어요.');
      setPopup(null);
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
  function openDialog(name, trigger) {
    // Safari의 포인터 클릭도 대화상자를 닫을 때 원래 단추로 돌아오게 한다.
    trigger.focus({ preventScroll: true });
    setPopup(name);
  }
  function openLibrary(next, trigger) {
    setTab(next);
    announce('');
    openDialog('library', trigger);
  }
  function pickFromList(id) {
    setSelected(id);
    announce('');
    setPopup(null);
  }
  const library = (
    <HousingLibrary
      tab={tab}
      onTab={(next) => {
        setTab(next);
        announce('');
      }}
      draft={draft}
      setDraft={(next) => {
        setDraft(next);
        announce('');
      }}
      onAdd={add}
      items={items}
      selected={selected}
      onPick={pickFromList}
      feedback={isError && popup === 'library' ? message : ''}
    />
  );
  return (
    <div class="hp-app hp-studio">
      <header class="hp-top">
        <div class="hp-brand">
          <img src="./room-ggu-icon.png" alt="" width="35" height="35" />
          <b>룸꾸</b>
          <span>입주 전 가구 배치</span>
        </div>
        <button
          class="hp-more"
          onClick={(e) => openDialog('tools', e.currentTarget)}
          aria-haspopup="dialog"
        >
          <Icon name="layout-grid" size={16} /> 다른 도구
        </button>
      </header>
      <main class="hp-desk">
        <div class="hp-property">
          <div>
            <p>
              <Icon name="house" size={15} />
              행복주택 <i /> 경기 과천시
            </p>
            <h1>{COMPLEX}</h1>
          </div>
          <fieldset class="hp-types">
            <legend>주택형 · 전용면적</legend>
            {HOUSING_PLANS.map((p) => (
              <label class={p.type === plan.type ? 'chosen' : ''} key={p.type}>
                <input
                  type="radio"
                  name="housing-type"
                  checked={p.type === plan.type}
                  onChange={() => choose(p)}
                />
                <b>{p.type}</b>
                <span>{p.area} m²</span>
              </label>
            ))}
          </fieldset>
        </div>
        <div class="hp-editor">
          <section class="hp-board" aria-labelledby="hp-board-title">
            <div class="hp-board-head">
              <div>
                <Icon name="layout-grid" size={18} />
                <h2 id="hp-board-title">{plan.type} 평면도</h2>
              </div>
              <button class="hp-info" onClick={(e) => openDialog('info', e.currentTarget)}>
                <Icon name="circle-help" size={16} />
                도면 정보
              </button>
            </div>
            <div class={zoomed ? 'hp-surface hp-zoom' : 'hp-surface'}>
              <HousingPlan
                key={plan.type}
                plan={plan}
                items={items}
                selected={selected}
                zoomed={zoomed}
                onSelect={(id) => {
                  if (id !== selected) {
                    setSelected(id);
                    announce('');
                  }
                }}
                onMove={change}
                onMessage={announce}
              />
              <div class="hp-view" role="group" aria-label="도면 보기">
                <button aria-pressed={!zoomed} onClick={() => setZoomed(false)}>
                  <Icon name="scan" size={15} />집 전체
                </button>
                <button aria-pressed={zoomed} onClick={() => setZoomed(true)}>
                  <Icon name="maximize-2" size={15} />
                  거실 확대
                </button>
              </div>
            </div>
            <div class="hp-legend">
              <span>
                <i />
                고정 구조
              </span>
              <span>
                <i />
                가구 배치 공간
              </span>
              <span>
                <i />
                출입구 여유
              </span>
              <small>단위 cm</small>
            </div>
            <div class="hp-board-tools">
              {item ? (
                <ItemControls
                  item={item}
                  items={items}
                  plan={plan}
                  onChange={change}
                  onDelete={remove}
                />
              ) : (
                <div class="hp-guide">
                  <Icon name="move" size={19} />
                  <span>
                    {items.length
                      ? '가구를 선택해 회전하거나 여유 폭을 확인하세요.'
                      : '가져갈 가구를 고르고 실제 치수로 놓아 보세요.'}
                  </span>
                </div>
              )}
              <div role="status" class={'hp-message' + (isError ? ' hp-error' : '')}>
                {popup === 'library' ? '' : message}
              </div>
            </div>
          </section>
          {!compact && (
            <aside aria-label="가구 도구" class="hp-side">
              {library}
            </aside>
          )}
        </div>
        <footer class="hp-footer">
          <span class="hp-storage">
            <Icon name={saved ? 'check' : 'circle-alert'} size={15} />
            {saved ? '이 브라우저에 주택형별 자동 저장' : '이번 배치는 화면에만 보관해요.'}
          </span>
          <span>실내 치수와 설비 위치는 추정값이에요.</span>
        </footer>
      </main>
      {compact && (
        <div class="hp-mobile-dock">
          <button onClick={(e) => openLibrary('list', e.currentTarget)}>
            <Icon name="layers" size={17} />
            놓은 가구 {items.length}
          </button>
          <button class="hp-primary" onClick={(e) => openLibrary('add', e.currentTarget)}>
            <Icon name="plus" size={18} />
            가구 추가
          </button>
        </div>
      )}
      {popup === 'library' && compact && (
        <StudioDialog title="가구 배치" sheet onClose={() => setPopup(null)}>
          {library}
        </StudioDialog>
      )}
      {popup === 'tools' && (
        <StudioDialog title="다른 도구" onClose={() => setPopup(null)}>
          <nav class="hp-tools-menu" aria-label="다른 도구">
            <a href="?tool=housing">
              <Icon name="house" />
              <span>
                <b>SH 행복주택 자가진단</b>
                <small>접수가 끝난 SH 공고로 신청 조건 살펴보기</small>
              </span>
              <Icon name="arrow-right" size={17} />
            </a>
            <a href="?editor=free">
              <Icon name="layout-grid" />
              <span>
                <b>자유 편집기</b>
                <small>내 방을 직접 그리고 3D로 꾸미기</small>
              </span>
              <Icon name="arrow-right" size={17} />
            </a>
          </nav>
        </StudioDialog>
      )}
      {popup === 'info' && (
        <StudioDialog title="도면 정보" onClose={() => setPopup(null)}>
          <div class="hp-info-body">
            <h3>
              {COMPLEX} · {plan.type}
            </h3>
            <dl>
              <div>
                <dt>전용면적</dt>
                <dd>{plan.area} m²</dd>
              </div>
              <div>
                <dt>도면 확인일</dt>
                <dd>{CHECKED}</dd>
              </div>
            </dl>
            <p>
              바깥 치수선은 LH 도면의 표기값이에요. 벽 두께, 설비 위치와 가구 주변의 여유 폭은
              그림에서 추정했어요. 옆에 남는 폭은 양옆의 가구, 고정 설비, 출입구 여유 공간 또는 배치
              경계 중 가장 가까운 곳까지 잰 거리예요.
            </p>
            <p>
              도면의 가구를 끌어 옮기세요. 키보드로는 방향키로 5 cm, Shift와 방향키로 25 cm씩
              움직여요.
            </p>
            <a href={plan.drawing} target="_blank" rel="noreferrer">
              LH 원본 평면도 ↗
            </a>
            <a href={NOTICE} target="_blank" rel="noreferrer">
              모집공고 ↗
            </a>
          </div>
        </StudioDialog>
      )}
    </div>
  );
}
