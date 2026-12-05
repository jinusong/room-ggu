import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { HOUSING_FEATURES as features } from '../app/housing-features.js';
import {
  housingCommonPreparationItems,
  housingSavedPreparationItems,
} from '../app/housing-preparation.js';
import {
  HOUSING_PROGRESS_KEY,
  readProgress,
  updateProgress,
  clearProgress,
} from '../app/housing-progress.js';
import {
  HOUSING_FURNITURE_KEY,
  NOTE_FURNITURE,
  readFurnitureNotes,
  clearFurnitureNotes,
} from '../app/housing-furniture-notes.js';
import { HousingPlanLinks } from './HousingNextSteps.jsx';
import { Icon } from './icons.js';
import { Action, Measure } from '../design/components.jsx';
import './HousingSavedPreparation.css';

const COMMON_ITEMS = housingCommonPreparationItems();
const COMMON_IDS = new Set(COMMON_ITEMS.map((item) => item.id));
const canCheck = features.preparationChecklist && features.checklistPersistence;
function savedSnapshot() {
  const progress = canCheck ? readProgress() : { checked: {}, saved: true };
  const furniture = features.furnitureBridge ? readFurnitureNotes() : { notes: [], saved: true };
  return {
    items: housingSavedPreparationItems(progress.checked),
    checked: progress.checked,
    furniture: furniture.notes,
    readFailed: !progress.saved || !furniture.saved,
  };
}
const hasRecords = (snapshot) => snapshot.items.length > 0 || snapshot.furniture.length > 0;

export function HousingSavedPreparation() {
  const [snapshot, setSnapshot] = useState(savedSnapshot);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const feedback = useRef(null);
  const focusAfterChange = useRef(false);

  function refresh() {
    const next = savedSnapshot();
    if (!hasRecords(next) && !(open && editing) && root.current?.contains(document.activeElement)) {
      setMessage(
        next.readFailed
          ? '브라우저에 저장한 기록을 읽지 못했어요. 브라우저 설정에서 사이트 데이터를 확인하세요.'
          : '저장한 준비 기록이 없어요. 다른 창에서 지웠을 수 있어요.',
      );
      setFailed(next.readFailed);
      focusAfterChange.current = true;
    }
    setSnapshot(next);
    return next;
  }
  useEffect(() => {
    const sync = (event) => {
      if (
        event.type !== 'storage' ||
        event.key === null ||
        event.key === HOUSING_PROGRESS_KEY ||
        event.key === HOUSING_FURNITURE_KEY
      )
        refresh();
    };
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, [open, editing]);
  useLayoutEffect(() => {
    if (!focusAfterChange.current) return;
    focusAfterChange.current = false;
    (hasRecords(snapshot) || (open && editing) ? trigger.current : feedback.current)?.focus();
  }, [snapshot, open, editing]);

  function check(id, input) {
    if (!canCheck || !COMMON_IDS.has(id)) return;
    // 다른 창의 유형별 체크를 보존하고, 이번에 바꾼 공통 ID 하나만 합친다.
    const updated = updateProgress({ [id]: input.checked }, snapshot.checked);
    if (!updated.saved) {
      input.checked = !!snapshot.checked[id];
      setFailed(true);
      setMessage(
        '체크를 저장하지 못해 이전 표시를 유지했어요. 다시 누르거나 브라우저 설정에서 사이트 데이터를 확인하세요.',
      );
      return;
    }
    const next = savedSnapshot();
    setSnapshot(next);
    setEditing(true);
    setFailed(false);
    setMessage(
      hasRecords(next)
        ? '체크 기록을 저장했어요.'
        : '체크를 모두 해제했어요. 이 화면에서 다른 공통 항목을 다시 체크할 수 있어요.',
    );
  }

  function clear(kind) {
    const cleared = kind === 'checks' ? clearProgress() : clearFurnitureNotes();
    setFailed(!cleared);
    if (!cleared) {
      setMessage(
        '브라우저의 저장 기록을 지우지 못했어요. 다시 누르거나 브라우저 설정에서 사이트 데이터를 확인하세요.',
      );
      return;
    }
    setSnapshot(savedSnapshot());
    setEditing(false);
    setMessage(
      kind === 'checks'
        ? '저장한 체크 기록을 지웠어요. 진단 답변과 가구 치수는 바뀌지 않았어요.'
        : '저장한 가구 치수 메모를 지웠어요. 평면도에 놓은 가구는 그대로예요.',
    );
    focusAfterChange.current = true;
  }

  if (!hasRecords(snapshot) && !message) return null;
  return (
    <section class="housing-saved-preparation" ref={root} aria-label="저장한 입주 준비 기록">
      {(hasRecords(snapshot) || (open && editing)) && (
        <>
          <Action
            variant="quiet"
            type="button"
            class="housing-saved-toggle"
            ref={trigger}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => {
              if (open) {
                setOpen(false);
                setEditing(false);
                if (!hasRecords(snapshot)) {
                  setMessage('저장한 준비 기록이 없어요.');
                  focusAfterChange.current = true;
                }
              } else {
                const next = refresh();
                if (hasRecords(next)) setOpen(true);
              }
            }}
          >
            <span>내 입주 준비 이어보기</span>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} />
          </Action>
          <div id={id} hidden={!open} class="housing-saved-content">
            {open && (
              <>
                <p>이 브라우저에 남긴 체크와 가구 치수예요. 진단 답변과 결과는 저장하지 않아요.</p>
                {snapshot.furniture.length > 0 && (
                  <div class="housing-saved-group">
                    <h4>저장한 가구 치수</h4>
                    <ul class="housing-saved-furniture-list">
                      {snapshot.furniture.map((note) => (
                        <li key={note.type}>
                          <span>{NOTE_FURNITURE.find((item) => item.type === note.type).name}</span>
                          <Measure kind="recorded">
                            {note.width} × {note.depth} cm
                          </Measure>
                        </li>
                      ))}
                    </ul>
                    <p>
                      가로 × 깊이 기준이에요. 지원 도면의 가구 도구에서 불러온 뒤 치수를 고치거나
                      직접 놓을 수 있어요.
                    </p>
                    <Action
                      variant="quiet"
                      type="button"
                      class="housing-saved-clear"
                      onClick={() => clear('furniture')}
                    >
                      치수 메모 지우기
                    </Action>
                    <HousingPlanLinks />
                  </div>
                )}
                {canCheck && (
                  <fieldset class="housing-saved-common">
                    <legend>공통 준비 항목</legend>
                    <p>모든 신청 유형에 공통인 준비 메모예요. 공고가 바뀌면 다시 확인하세요.</p>
                    {COMMON_ITEMS.map((item) => (
                      <label key={item.id}>
                        <input
                          type="checkbox"
                          checked={!!snapshot.checked[item.id]}
                          onChange={(event) => check(item.id, event.currentTarget)}
                        />
                        <strong>{item.title}</strong>
                      </label>
                    ))}
                  </fieldset>
                )}
                {snapshot.items.some((item) => !COMMON_IDS.has(item.id)) && (
                  <div class="housing-saved-group">
                    <h4>이전에 확인한 준비 항목</h4>
                    <p>
                      당시 체크한 항목만 보여요. 현재 자격이나 준비 완료를 뜻하지 않으며, 공고가
                      바뀌면 다시 확인하세요.
                    </p>
                    <ul>
                      {snapshot.items
                        .filter((item) => !COMMON_IDS.has(item.id))
                        .map((item) => (
                          <li key={item.id}>{item.title}</li>
                        ))}
                    </ul>
                  </div>
                )}
                {snapshot.items.length > 0 && (
                  <Action
                    variant="quiet"
                    class="housing-saved-clear"
                    onClick={() => clear('checks')}
                  >
                    체크 기록 지우기
                  </Action>
                )}
              </>
            )}
          </div>
        </>
      )}
      <p
        class={'housing-saved-feedback' + (failed ? ' is-error' : '')}
        ref={feedback}
        role="status"
        tabIndex={-1}
      >
        {message}
      </p>
    </section>
  );
}
