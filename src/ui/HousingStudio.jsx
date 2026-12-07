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
  blockedPassages,
  horizontalClearances,
  layoutHash,
  nearestHousingSpot,
  placementIssue,
  readLayoutHash,
  restoreHousingItems,
} from '../app/housing-layout.js';
import { carryHousingItems } from '../app/housing-fit.js';
import { readFurnitureNotes } from '../app/housing-furniture-notes.js';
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

// 빈 주택형에 이어 놓을 가구: 다른 주택형에 놓은 가구가 먼저, 없으면 저장한 치수 메모.
function carrySource(plan, records) {
  for (const other of HOUSING_PLANS) {
    if (other.id === plan.id || other.noticeId !== plan.noticeId) continue;
    const placed = records[other.id]?.items || [];
    if (placed.length)
      return {
        label: other.type + '에 놓은 가구',
        from: other.type,
        items: placed.map((i) => ({
          type: i.type,
          width: i.dims[0],
          depth: i.dims[2],
          color: i.color,
          sources: i.sources,
        })),
      };
  }
  const notes = readFurnitureNotes().notes;
  if (!notes.length) return null;
  return {
    label: '준비 메모에 저장한 가구',
    items: notes.map((n) => ({ ...n, sources: ['준비 메모', '가구 높이 기본값', '준비 메모'] })),
  };
}
const sizeText = (s) => TYPES[s.type].name + ' ' + s.width + ' × ' + s.depth + ' cm';

function CarryPanel({ source, onCarry }) {
  return (
    <div class="hp-carry" role="group" aria-label="이어 놓을 가구">
      <Icon name="copy" size={19} />
      <span>
        <strong>{source.label}</strong>
        <small>{source.items.map(sizeText).join(' · ')}</small>
      </span>
      <Action variant="secondary" onClick={onCarry}>
        같은 치수로 놓기
      </Action>
    </div>
  );
}

// 복사 결과는 도면 아래의 안내 줄(announce)로 알린다. 화면에 상태 영역을 하나만 둔다.
function ShareLayout({ plan, items, announce }) {
  const [status, setStatus] = useState('');
  const field = useRef(null);
  const url = new URL(studioLink(plan) + layoutHash(items), location.href).href;
  useEffect(() => setStatus(''), [url]);
  useEffect(() => {
    if (status === 'manual') field.current?.focus();
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('');
      announce('배치 링크를 복사했어요. 받은 사람도 같은 자리에서 열어요.');
    } catch {
      setStatus('manual');
      announce('복사가 막혀 있어요. 아래 주소를 직접 복사해 주세요.', true);
    }
  }
  return (
    <span class="hp-share">
      <button type="button" onClick={copy} disabled={!items.length}>
        <Icon name="link" size={15} />
        배치 링크 복사
      </button>
      {!items.length && <span>가구를 놓으면 링크로 보낼 수 있어요.</span>}
      {status === 'manual' && (
        <label>
          이 주소를 복사하세요
          <input
            ref={field}
            type="url"
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            readOnly
          />
        </label>
      )}
    </span>
  );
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
  // 눌러서 사라지는 단추(이어 놓기·링크 배치)의 초점을 다음에 할 일로 옮긴다.
  const board = useRef(null);
  const [focusNext, setFocusNext] = useState(null);
  useEffect(() => {
    if (!focusNext || !board.current) return;
    const target =
      (focusNext === 'undo' && board.current.querySelector('.hp-incoming button')) ||
      board.current.querySelector('[data-furniture][aria-pressed="true"]') ||
      board.current.querySelector('[data-furniture]') ||
      board.current.querySelector('#hp-board-title');
    target?.focus({ preventScroll: true });
    setFocusNext(null);
  }, [focusNext]);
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
  // 링크로 받은 배치. 지금 배치가 비어 있으면 바로 열고, 있으면 바꿀지 묻는다.
  const [incoming, setIncoming] = useState(null);
  const [previous, setPrevious] = useState(null);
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
  // 링크로 연 배치는 새로 열 때와, 열어 둔 화면에 링크를 붙여 넣어 # 뒤만 바뀔 때 모두 읽는다.
  function receiveLink() {
    if (!location.hash) return;
    const shared = readLayoutHash(plan, location.hash);
    if (!shared) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (shared.error) {
      announce(shared.error, true);
      return;
    }
    // 다른 창이 먼저 저장해 바로 열지 못하면 링크 배치를 버리지 않고 바꿀지 묻는다.
    if (!items.length && commit(shared.items)) {
      announce('링크에 담긴 배치를 열었어요. 가구를 옮기면 이 브라우저에 저장돼요.');
      return;
    }
    setSelected(null);
    setIncoming(shared.items);
  }
  useEffect(receiveLink, []);
  useEffect(() => {
    window.addEventListener('hashchange', receiveLink);
    return () => window.removeEventListener('hashchange', receiveLink);
  });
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
    setIncoming(null);
    setPrevious(null);
    setPlan(next);
    history.replaceState(null, '', studioLink(next));
    setZoomed(false);
    setSelected(null);
    announce('');
    try {
      localStorage.setItem(lastTypeKey, next.id);
    } catch {}
  }
  function commit(next, keepUndo = false) {
    if (!keepUndo) setPrevious(null);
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
      announce(
        type === 'desk'
          ? '책상 자리를 찾았어요. 의자를 뺄 공간과 통로 폭은 도면에서 직접 확인하세요.'
          : TYPES[type].name + ' 자리를 찾았어요. 문 여닫이와 통로 폭은 도면에서 직접 확인하세요.',
      );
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
  const carry = !items.length && !incoming ? carrySource(plan, records) : null;
  const blocked = blockedPassages(plan, items);
  function carryOver() {
    const { items: placed, missed } = carryHousingItems(plan, [], carry.items);
    if (!placed.length) {
      announce('같은 치수로 놓을 자리를 찾지 못했어요. 가구 추가에서 치수를 바꿔 보세요.', true);
      return;
    }
    if (!commit(placed)) return;
    setSelected(placed[0].id);
    setFocusNext('item');
    announce(
      (carry.from ? carry.from + '와 ' : '') +
        '같은 치수로 가구 ' +
        placed.length +
        '개를 놓았어요. 위치는 ' +
        plan.type +
        ' 도면에서 새로 찾았어요.' +
        (missed.length ? ' ' + missed.map(sizeText).join(', ') + '는 자리를 찾지 못했어요.' : ''),
      missed.length > 0,
    );
  }
  function acceptIncoming() {
    const before = items;
    if (!commit(incoming, true)) return;
    setPrevious(before);
    setIncoming(null);
    setSelected(null);
    setFocusNext('undo');
    announce('링크의 배치로 바꿨어요.');
  }
  function restorePrevious() {
    if (!commit(previous)) return;
    setFocusNext('item');
    announce('이전 배치로 되돌렸어요.');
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
          <section class="hp-board" aria-labelledby="hp-board-title" ref={board}>
            <div class="hp-board-head">
              <div>
                <Icon name="layout-grid" size={18} />
                <h2 id="hp-board-title" tabindex="-1">
                  {plan.type} 평면도
                </h2>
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
                flagged={blocked.map((b) => b.item.id)}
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
            {(incoming || previous) && (
              <div class="hp-incoming" role="region" aria-label="링크로 받은 배치">
                {incoming ? (
                  <>
                    <p>
                      <strong>링크에 담긴 배치 · 가구 {incoming.length}개</strong>
                      <small>
                        지금 {plan.type} 배치(가구 {items.length}개)를 이 배치로 바꿀까요?
                      </small>
                    </p>
                    <Action onClick={acceptIncoming}>링크 배치로 바꾸기</Action>
                    <Action
                      variant="secondary"
                      onClick={() => {
                        setIncoming(null);
                        setFocusNext('item');
                        announce('지금 배치를 유지했어요.');
                      }}
                    >
                      지금 배치 유지
                    </Action>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>링크의 배치로 바꿨어요</strong>
                      <small>바꾸기 전 배치(가구 {previous.length}개)로 돌아갈 수 있어요.</small>
                    </p>
                    <Action variant="secondary" onClick={restorePrevious}>
                      이전 배치로 되돌리기
                    </Action>
                  </>
                )}
              </div>
            )}
            {blocked.length > 0 && (
              <p class="hp-blocked">
                <Icon name="circle-alert" size={16} />
                {[...new Set(blocked.map((b) => b.name))].join('·')} 앞을 막은 가구가 있어요:{' '}
                {blocked.map((b) => TYPES[b.item.type].name).join(', ')}. 옮기면 바로 저장돼요.
              </p>
            )}
            <div class="hp-board-tools">
              {item ? (
                <ItemControls
                  item={item}
                  items={items}
                  plan={plan}
                  onChange={change}
                  onDelete={remove}
                />
              ) : carry ? (
                <CarryPanel source={carry} onCarry={carryOver} />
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
          <ShareLayout plan={plan} items={items} announce={announce} />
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
