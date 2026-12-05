import { useId, useRef, useState } from 'preact/hooks';
import {
  NOTE_FURNITURE,
  furnitureMeasure,
  writeFurnitureNotes,
  clearFurnitureNotes,
} from '../app/housing-furniture-notes.js';
import { HousingPlanLinks } from './HousingNextSteps.jsx';
import { Action, Field } from '../design/components.jsx';

function asDraft(notes) {
  return Object.fromEntries(
    NOTE_FURNITURE.map(({ type }) => {
      const note = notes.find((n) => n.type === type);
      return [type, { width: note?.width ?? '', depth: note?.depth ?? '' }];
    }),
  );
}
export function HousingFurnitureNotes({ notes, saved, onChange, onBridgeReadyChange, headingId }) {
  const [draft, setDraft] = useState(() => asDraft(notes));
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState('');
  const id = useId();
  const heading = headingId || id;
  const form = useRef(null);
  const issue = (type, field) => {
    const row = draft[type];
    return (row.width !== '' || row.depth !== '') && furnitureMeasure(row[field]) === null;
  };
  const dirty = JSON.stringify(asDraft(notes)) !== JSON.stringify(draft);
  const bridgeReady = saved && notes.length > 0 && !dirty;
  function save(e) {
    e.preventDefault();
    setSubmitted(true);
    const invalid = NOTE_FURNITURE.some(({ type }) => issue(type, 'width') || issue(type, 'depth'));
    if (invalid) {
      setMessage('가로와 깊이를 모두 확인해 주세요.');
      const type = NOTE_FURNITURE.find(
        ({ type }) => issue(type, 'width') || issue(type, 'depth'),
      ).type;
      const field = issue(type, 'width') ? 'width' : 'depth';
      form.current.querySelector(`[name="${type}-${field}"]`)?.focus();
      return;
    }
    const next = NOTE_FURNITURE.filter(({ type }) => draft[type].width !== '').map(({ type }) => ({
      type,
      width: furnitureMeasure(draft[type].width),
      depth: furnitureMeasure(draft[type].depth),
    }));
    if (!next.length) {
      setMessage('가구 치수를 한 개 이상 입력해 주세요.');
      return;
    }
    const saved = writeFurnitureNotes(next);
    onChange(next, saved);
    onBridgeReadyChange(saved);
    setDraft(asDraft(next));
    setMessage(
      saved
        ? '가구 치수를 저장했어요. 아래에서 지원 도면을 고르세요.'
        : '이 브라우저에 저장하지 못했어요. 치수는 이번 화면과 내려받는 메모에만 담아요.',
    );
  }
  return (
    <section class="housing-furniture-notes housing-preparation-module" aria-labelledby={heading}>
      <h4 id={heading} tabIndex={-1}>
        가져갈 가구 치수 메모
      </h4>
      <p>
        침대·책상의 가로와 깊이를 cm로 적어 두세요. 저장한 치수는 지원 도면의 가구 도구에서 불러올
        수 있어요.
      </p>
      <p id={`${id}-help`}>
        1~1500cm, 소수점 한 자리까지 입력해요. 사용하지 않을 가구는 두 칸 모두 비워 두세요.
      </p>
      <form ref={form} onSubmit={save} noValidate>
        {NOTE_FURNITURE.map(({ type, name }) => (
          <fieldset key={type}>
            <legend>{name}</legend>
            <div class="housing-note-dimensions">
              {['width', 'depth'].map((field) => {
                const key = `${type}-${field}`,
                  bad = (submitted || touched[key]) && issue(type, field);
                return (
                  <Field
                    key={field}
                    label={`${field === 'width' ? '가로' : '깊이'} (cm)`}
                    error={bad ? '1~1500cm로 입력하세요. 소수점은 한 자리까지예요.' : undefined}
                  >
                    {({ id: fieldId, describedBy, invalid }) => (
                      <input
                        id={fieldId}
                        type="number"
                        inputMode="decimal"
                        min="1"
                        max="1500"
                        step="0.1"
                        name={key}
                        aria-label={`${name} ${field === 'width' ? '가로' : '깊이'} (cm)`}
                        value={draft[type][field]}
                        aria-invalid={invalid}
                        aria-describedby={[`${id}-help`, describedBy].filter(Boolean).join(' ')}
                        onBlur={() => setTouched({ ...touched, [key]: true })}
                        onInput={(e) => {
                          const next = {
                            ...draft,
                            [type]: { ...draft[type], [field]: e.currentTarget.value },
                          };
                          setDraft(next);
                          onBridgeReadyChange(
                            saved &&
                              notes.length > 0 &&
                              JSON.stringify(asDraft(notes)) === JSON.stringify(next),
                          );
                          setMessage('');
                        }}
                      />
                    )}
                  </Field>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div class="housing-module-actions">
          <Action variant="primary" type="submit">
            가구 치수 저장
          </Action>
          <Action
            variant="quiet"
            type="button"
            onClick={() => {
              const cleared = clearFurnitureNotes();
              onChange([], cleared);
              onBridgeReadyChange(false);
              setDraft(asDraft([]));
              setTouched({});
              setSubmitted(false);
              setMessage(
                cleared
                  ? '저장한 치수 메모를 지웠어요. 평면도에 놓은 가구는 그대로예요.'
                  : '화면의 치수는 지웠지만 브라우저의 저장 기록을 지우지 못했어요. 브라우저 설정에서 사이트 데이터를 확인하세요.',
              );
            }}
          >
            치수 메모 지우기
          </Action>
        </div>
        <p class="housing-module-status" role="status">
          {message ||
            (dirty
              ? '아직 저장하지 않은 치수가 있어요. 바꾼 치수는 저장한 뒤 도면에서 불러오세요.'
              : notes.length
                ? saved
                  ? '이 브라우저에 저장한 가구 종류와 치수만 불러왔어요.'
                  : '치수는 이번 화면과 내려받는 메모에만 담아요. 도면에서는 불러올 수 없어요.'
                : '아직 저장한 가구 치수가 없어요.')}
        </p>
      </form>
      {bridgeReady && (
        <div class="housing-furniture-next">
          <p>
            도면의 가구 도구에서 저장한 치수를 불러오세요. 평면도에 놓기를 눌러야 배치에 추가돼요.
          </p>
          <HousingPlanLinks />
        </div>
      )}
    </section>
  );
}
