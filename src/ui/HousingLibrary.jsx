import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { FURNITURE } from '../app/housing-plans.js';
import { Icon } from './icons.js';
import { HOUSING_FEATURES } from '../app/housing-features.js';
import { HousingFurnitureImport } from './HousingFurnitureImport.jsx';
import { Action, Field, FilterButton, Measure, Notice } from '../design/components.jsx';

export function StudioDialog({ title, sheet, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      class={'hp-dialog' + (sheet ? ' hp-sheet' : '')}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          onClose();
      }}
    >
      <div class="hp-dialog-head">
        <h2>{title}</h2>
        <button type="button" aria-label="닫기" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function furnitureDraft(type = 'bed') {
  const [width, , depth] = TYPES[type].presets[0].dims;
  return { type, width, depth, entered: {} };
}

function Preview({ type }) {
  return (
    <img
      src={'./housing-furniture/' + type + '.webp'}
      alt=""
      width="140"
      height="105"
      draggable="false"
    />
  );
}

function dimensionError(input) {
  const validity = input.validity;
  if (validity.badInput || validity.valueMissing) return 'cm 단위 숫자를 입력해 주세요.';
  if (validity.rangeUnderflow || validity.rangeOverflow) return '1~1500cm 범위로 입력해 주세요.';
  if (validity.stepMismatch) return '0.1cm 간격으로 입력해 주세요.';
  return '';
}

export function HousingLibrary({
  tab,
  onTab,
  draft,
  setDraft,
  onAdd,
  items,
  selected,
  onPick,
  feedback,
}) {
  const [errors, setErrors] = useState({});
  const replaceDraft = (next) => {
    setErrors({});
    setDraft(next);
  };
  const isAdding = tab === 'add';
  return (
    <div class="hp-library">
      <div class="hp-lib-switch" role="group" aria-label="가구 작업">
        <FilterButton selected={isAdding} onClick={() => onTab('add')}>
          <Icon name="plus" size={17} />
          가구 추가
        </FilterButton>
        <FilterButton selected={!isAdding} onClick={() => onTab('list')}>
          <Icon name="layers" size={16} />
          놓은 가구 <b>{items.length}</b>
        </FilterButton>
      </div>
      {HOUSING_FEATURES.furnitureBridge && (
        <HousingFurnitureImport
          onUse={(note) => {
            replaceDraft({ ...note, entered: { width: true, depth: true } });
            onTab('add');
          }}
        />
      )}
      {isAdding ? (
        <form
          class="hp-form"
          onSubmit={(e) => {
            e.preventDefault();
            onAdd(draft.type, Number(draft.width), Number(draft.depth));
          }}
        >
          <fieldset class="hp-palette">
            <legend>가구 고르기</legend>
            <div class="hp-cards">
              {FURNITURE.map((type) => (
                <label key={type} class={type === draft.type ? 'chosen' : ''}>
                  <input
                    type="radio"
                    name="furniture-kind"
                    checked={draft.type === type}
                    value={type}
                    onChange={() => replaceDraft(furnitureDraft(type))}
                  />
                  <Preview type={type} />
                  <span>{TYPES[type].name}</span>
                  {type === draft.type && (
                    <i>
                      <Icon name="check" size={11} />
                    </i>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <div class="hp-sizing">
            <h3>{TYPES[draft.type].name} 치수</h3>
            <p>가져갈 가구의 크기를 입력하세요.</p>
            <div class="hp-pair">
              {[
                ['가로', 'width'],
                ['깊이', 'depth'],
              ].map(([label, field]) => (
                <Field
                  key={field}
                  class="hp-dimension-field"
                  label={label}
                  error={errors[field]}
                  help={
                    <Measure kind={draft.entered?.[field] ? 'recorded' : 'draft'}>
                      {draft.entered?.[field]
                        ? '직접 입력'
                        : draft.entered?.[field] === false
                          ? '입력 중'
                          : '기본 초안'}
                    </Measure>
                  }
                >
                  {({ id, describedBy, invalid }) => (
                    <span class="hp-dimension-input">
                      <input
                        id={id}
                        aria-label={label + ' (cm)'}
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        type="number"
                        inputMode="decimal"
                        min="1"
                        max="1500"
                        step=".1"
                        required
                        value={draft[field]}
                        onInput={(e) => {
                          const input = e.currentTarget;
                          const error = dimensionError(input);
                          // 처음 오류는 blur/네이티브 invalid에서 알리고, 이후에는 바로 복구한다.
                          setErrors((previous) =>
                            previous[field] ? { ...previous, [field]: error } : previous,
                          );
                          setDraft({
                            ...draft,
                            [field]: input.value,
                            entered: { ...draft.entered, [field]: input.validity.valid },
                          });
                        }}
                        onBlur={(e) => {
                          const error = dimensionError(e.currentTarget);
                          setErrors((previous) => ({
                            ...previous,
                            [field]: error,
                          }));
                        }}
                        onInvalid={(e) => {
                          const error = dimensionError(e.currentTarget);
                          setErrors((previous) => ({
                            ...previous,
                            [field]: error,
                          }));
                        }}
                      />
                      <small>cm</small>
                    </span>
                  )}
                </Field>
              ))}
            </div>
          </div>
          <Action class="hp-place-action" type="submit">
            <Icon name="plus" size={18} />
            평면도에 놓기
          </Action>
          {feedback && (
            <Notice tone="danger" class="hp-form-error" role="alert">
              {feedback}
            </Notice>
          )}
        </form>
      ) : (
        <div class="hp-placed">
          {items.length ? (
            <ul>
              {items.map((i, n) => (
                <li key={i.id}>
                  <button aria-pressed={selected === i.id} onClick={() => onPick(i.id)}>
                    <Preview type={i.type} />
                    <span>
                      <strong>
                        {TYPES[i.type].name} {n + 1}
                      </strong>
                      <small>
                        {i.dims[0]} × {i.dims[2]} cm
                      </small>
                    </span>
                    <Icon name={selected === i.id ? 'check' : 'chevron-right'} size={17} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div class="hp-empty">
              <Icon name="armchair" size={32} />
              <h3>아직 놓은 가구가 없어요</h3>
              <Action variant="secondary" onClick={() => onTab('add')}>
                첫 가구 고르기 <Icon name="arrow-right" size={16} />
              </Action>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
