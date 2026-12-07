import { useEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { COLORS } from '../data.js';
import {
  HOUSING_PLANS,
  studioLink,
  STORAGE_PREFIX,
  housingStorageKey,
} from '../app/housing-plans.js';
import {
  addHousingItem,
  horizontalClearances,
  nearestHousingSpot,
  placementIssue,
  restoreHousingItems,
} from '../app/housing-layout.js';
import { Icon } from './icons.js';
import { HousingHeader } from './HousingHeader.jsx';
import { HousingPlan } from './HousingPlan.jsx';
import { HousingLibrary, furnitureDraft } from './HousingLibrary.jsx';
import { DialogPanel } from '../design/task-components.jsx';
import { PlanInfoDialog } from './PlanInfoDialog.jsx';
import { Action, Measure } from '../design/components.jsx';
import '../styles/housing.css';

const lastTypeKey = STORAGE_PREFIX + 'last';
function readPlan(plan) {
  try {
    const raw = localStorage.getItem(housingStorageKey(plan));
    return { items: restoreHousingItems(plan, raw), raw, saved: true };
  } catch {
    return { items: [], raw: null, saved: false };
  }
}
function initialType(plans) {
  try {
    const last = localStorage.getItem(lastTypeKey);
    return plans.find((p) => p.id === last || p.type === last) || plans[0];
  } catch {
    return plans[0];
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
        <Measure kind="draft">
          왼쪽 {gaps[0].cm} · 오른쪽 {gaps[1].cm} cm
        </Measure>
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
export function HousingStudio({ initialPlan, plans, onOpenEditor }) {
  const transferSeq = useRef(0);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  useEffect(() => {
    if (!opening) return;
    const timer = setTimeout(
      () =>
        setOpenError(
          '준비가 늦어지고 있어요. 취소한 뒤 인터넷 연결을 확인하고 다시 시도해 주세요.',
        ),
      15000,
    );
    return () => clearTimeout(timer);
  }, [opening]);
  useEffect(
    () => () => {
      transferSeq.current++;
    },
    [],
  );
  const [plan, setPlan] = useState(() => initialPlan || initialType(plans));
  const [records, setRecords] = useState(() =>
    Object.fromEntries(HOUSING_PLANS.map((p) => [p.id, readPlan(p)])),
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
  useEffect(() => {
    document.title = '룸꾸 — ' + plan.complexName + ' ' + plan.type + ' 가구 배치';
  }, [plan.id]);
  const { items, saved } = records[plan.id];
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
        if (e.key === null || e.key === housingStorageKey(p)) updateRecord(p.id, readPlan(p));
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function choose(next) {
    setPlan(next);
    history.replaceState(null, '', studioLink(next));
    setZoomed(false);
    setSelected(null);
    announce('');
    try {
      localStorage.setItem(lastTypeKey, next.id);
    } catch {}
  }
  function commit(next) {
    const key = housingStorageKey(plan),
      raw = JSON.stringify(next);
    let persisted = saved;
    if (saved) {
      try {
        if (localStorage.getItem(key) !== records[plan.id].raw) {
          updateRecord(plan.id, readPlan(plan));
          setSelected(null);
          announce('다른 창에서 저장한 배치를 불러왔어요. 다시 시도해 주세요.', true);
          return false;
        }
        localStorage.setItem(key, raw);
      } catch {
        persisted = false;
      }
    }
    updateRecord(plan.id, { items: next, raw, saved: persisted });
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
  function closeTransfer() {
    transferSeq.current++;
    setOpening(false);
    setPopup(null);
  }
  async function transfer() {
    const seq = ++transferSeq.current;
    setOpening(true);
    setOpenError('');
    try {
      await onOpenEditor(plan, structuredClone(items), () => seq === transferSeq.current);
    } catch (e) {
      if (seq === transferSeq.current)
        setOpenError(
          '룸꾸를 준비하지 못했어요. 기존 배치는 유지했어요. 인터넷 연결을 확인하고 새로고침해 주세요.',
        );
    } finally {
      if (seq === transferSeq.current) setOpening(false);
    }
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
      <HousingHeader type={plan.type} plan={plan} />
      <main class="hp-desk">
        <div class="hp-property">
          <div>
            <p>
              <Icon name="house" size={15} />
              행복주택 <i /> {plan.region}
            </p>
            <h1>{plan.complexName}</h1>
          </div>
          <fieldset class="hp-types">
            <legend>주택형 · 전용면적</legend>
            {plans.map((p) => (
              <label class={p.id === plan.id ? 'chosen' : ''} key={p.id}>
                <input
                  type="radio"
                  name="housing-type"
                  checked={p.id === plan.id}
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
              <div class="hp-board-links">
                <Action
                  variant="secondary"
                  aria-haspopup="dialog"
                  onClick={(e) => {
                    setOpenError('');
                    openDialog('transfer', e.currentTarget);
                  }}
                >
                  <Icon name="box" size={16} />
                  룸꾸로 불러오기 · 3D
                </Action>
                <button class="hp-info" onClick={(e) => openDialog('info', e.currentTarget)}>
                  <Icon name="circle-help" size={16} />
                  도면 정보
                </button>
              </div>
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
          <Action variant="secondary" onClick={(e) => openLibrary('list', e.currentTarget)}>
            <Icon name="layers" size={17} />
            놓은 가구 {items.length}
          </Action>
          <Action onClick={(e) => openLibrary('add', e.currentTarget)}>
            <Icon name="plus" size={18} />
            가구 추가
          </Action>
        </div>
      )}
      {popup === 'library' && compact && (
        <DialogPanel title="가구 배치" sheet onClose={() => setPopup(null)}>
          {library}
        </DialogPanel>
      )}
      {popup === 'transfer' && (
        <DialogPanel
          title="룸꾸에서 3D로 꾸미기"
          describedBy="hp-transfer-summary hp-transfer-undo"
          onClose={closeTransfer}
        >
          <div class="hp-transfer">
            <p id="hp-transfer-summary">
              <strong>
                {plan.complexName} {plan.type}
              </strong>
              의 공간 {plan.structure.editorRooms?.length || 0}개와 놓은 가구 {items.length}개를
              옮겨요.
            </p>
            <p>
              원본을 참고해 직사각형 공간으로 나눈 편집용 초안이에요. 놓은 가구의
              크기·위치·회전·색은 유지해요.
            </p>
            <details>
              <summary>원본과 달라지는 점</summary>
              <ul>
                <li>거실·주방·현관·욕실·발코니를 나누며, 벽 두께·여백·일부 설비는 생략해요.</li>
                <li>주방·붙박이 가구와 욕실 설비는 편집 가능한 초안으로 놓아요.</li>
                <li>
                  천장 높이는 2.4m, 창 높이는 1.2m로 가정해요. 발코니를 포함해 면적 합계가 공고의
                  전용면적과 달라요.
                </li>
              </ul>
            </details>
            <p id="hp-transfer-undo">
              현재 룸꾸 배치를 바꿔요. 불러온 뒤 <strong>실행 취소 한 번</strong>으로 이전 배치를
              복구해요. 이 화면의 주택형별 저장본은 유지해요.
            </p>
            <p role="alert">{openError}</p>
            <div class="hp-transfer-actions">
              <Action variant="secondary" onClick={closeTransfer}>
                취소
              </Action>
              <Action aria-disabled={opening || undefined} onClick={() => !opening && transfer()}>
                {opening ? '룸꾸 준비 중…' : '불러와서 3D 보기'}
              </Action>
            </div>
            <p class="hp-transfer-note" role="status">
              {opening
                ? '도면을 불러오는 중이에요. 취소할 수 있어요.'
                : '3D를 지원하지 않는 기기에서는 2D로 열어요.'}
            </p>
          </div>
        </DialogPanel>
      )}
      {popup === 'info' && <PlanInfoDialog plan={plan} onClose={() => setPopup(null)} />}
    </div>
  );
}
