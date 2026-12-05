import { useLayoutEffect, useRef } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { FURNITURE } from '../app/housing-plans.js';
import { Icon } from './icons.js';
import { HOUSING_FEATURES } from '../app/housing-features.js';
import { HousingFurnitureImport } from './HousingFurnitureImport.jsx';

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
  return { type, width, depth };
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
  const isAdding = tab === 'add';
  return (
    <div class="hp-library">
      <div class="hp-lib-switch" role="group" aria-label="가구 작업">
        <button aria-pressed={isAdding} onClick={() => onTab('add')}>
          <Icon name="plus" size={17} />
          가구 추가
        </button>
        <button aria-pressed={!isAdding} onClick={() => onTab('list')}>
          <Icon name="layers" size={16} />
          놓은 가구 <b>{items.length}</b>
        </button>
      </div>
      {HOUSING_FEATURES.furnitureBridge && (
        <HousingFurnitureImport
          onUse={(note) => {
            setDraft(note);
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
                    onChange={() => setDraft(furnitureDraft(type))}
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
                <label key={field}>
                  {label}
                  <span>
                    <input
                      aria-label={label + ' (cm)'}
                      type="number"
                      inputMode="decimal"
                      min="1"
                      max="1500"
                      step=".1"
                      required
                      value={draft[field]}
                      onInput={(e) => setDraft({ ...draft, [field]: e.currentTarget.value })}
                    />
                    <small>cm</small>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <button class="hp-primary" type="submit">
            <Icon name="plus" size={18} />
            평면도에 놓기
          </button>
          {feedback && (
            <p class="hp-form-error" role="alert">
              {feedback}
            </p>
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
              <button onClick={() => onTab('add')}>
                첫 가구 고르기 <Icon name="arrow-right" size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
