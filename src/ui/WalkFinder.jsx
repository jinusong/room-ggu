import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { closeWalkFinder, walkHold } from '../app/store.js';
import {
  FINDER_CATEGORIES,
  PRESET_TOTAL,
  defaultPreset,
  findTypes,
  typePick,
  HOTBAR,
  SLOT_COUNT,
} from '../app/walk-picks.js';
import { Icon } from './icons.js';
import { useSeenTypes, useThumbnails } from './use-thumbnails.js';

const size = (d) => `${d[0]}×${d[2]}`;

// 1인칭 가구 찾기. 2D 가구 고르기와 같은 카탈로그를 이름·용도로 찾고, 크기를 누르면 그 규격을 들고 걷기로 돌아간다.
export function WalkFinder() {
  const ref = useRef(null);
  const inputRef = useRef(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const list = findTypes(q, cat);
  // 보이는 줄의 그림만 그린다(93종을 한 번에 그리면 처음 여는 동안 화면이 무거워진다).
  const thumbs = useThumbnails(useSeenTypes(ref, [q, cat]));
  // 그려지자마자 키를 받는다. 화면이 바쁠 때 열자마자 누른 Esc가 걷기로 넘어가지 않게 한다.
  useLayoutEffect(() => {
    const before = document.activeElement;
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.isComposing) return;
      const typing = e.target.closest?.('input');
      if (e.key === 'Escape' || (!typing && e.code === 'KeyB')) {
        e.preventDefault();
        e.stopPropagation();
        closeWalkFinder();
        return;
      }
      if (e.key === 'Tab' && ref.current) {
        const all = [...ref.current.querySelectorAll('button:not(:disabled),input')].filter(
          (el) => el.offsetParent !== null,
        );
        const i = all.indexOf(document.activeElement);
        if (e.shiftKey ? i <= 0 : i === all.length - 1) {
          e.preventDefault();
          all[e.shiftKey ? all.length - 1 : 0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // 닫는 렌더가 끝나 아래 칸이 다시 보인 뒤에 원래 자리로 돌아간다.
      queueMicrotask(() => {
        if (before && before !== document.body && before.isConnected)
          before.focus?.({ preventScroll: true });
      });
    };
  }, []);
  const hold = (type, index) => walkHold(typePick(type, index));
  const firstTarget = () => ref.current?.querySelector('[data-finder-first]');
  const onSearchKey = (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      firstTarget()?.focus();
    } else if (e.key === 'Enter' && q.trim() && list.length) {
      // 검색어가 있을 때만 첫 결과의 기본 크기를 든다.
      e.preventDefault();
      hold(list[0], defaultPreset(list[0]));
    }
  };
  const thumb = (k) =>
    thumbs?.get(k) ? <img src={thumbs.get(k)} alt="" /> : <Icon name={TYPES[k].icon} size={22} />;
  const empty = (
    <div class="walk-finder-empty">
      <p>“{q || FINDER_CATEGORIES[cat]}”에 맞는 가구가 없어요.</p>
      <button
        type="button"
        class="btn"
        onClick={() => {
          setQ('');
          setCat('all');
          inputRef.current?.focus();
        }}
      >
        검색과 분류 초기화
      </button>
    </div>
  );
  return (
    <div
      class="walk-finder-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && closeWalkFinder()}
    >
      <section
        ref={ref}
        class="walk-finder"
        role="dialog"
        aria-modal="true"
        aria-labelledby="walk-finder-title"
      >
        <header class="walk-finder-head">
          <h2 id="walk-finder-title">가구 찾기</h2>
          <span class="mono">
            {Object.keys(TYPES).length}종 · {PRESET_TOTAL}가지 크기
          </span>
          <button
            type="button"
            class="walk-finder-close"
            aria-label="가구 찾기 닫기"
            onClick={() => closeWalkFinder()}
          >
            <Icon name="x" size={18} />
          </button>
        </header>
        <div class="search walk-finder-search">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            aria-label="가구 검색"
            placeholder="이름이나 용도로 찾기 (예: 식탁, 독서, 고양이)"
            value={q}
            onInput={(e) => setQ(e.currentTarget.value)}
            onKeyDown={onSearchKey}
          />
          {q && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => {
                setQ('');
                inputRef.current?.focus();
              }}
            >
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <div class="walk-finder-cats" role="group" aria-label="가구 분류">
          {Object.entries(FINDER_CATEGORIES).map(([k, v]) => (
            <button
              type="button"
              key={k}
              class={`chip ${cat === k ? 'is-active' : ''}`}
              aria-pressed={cat === k}
              onClick={() => setCat(k)}
            >
              {v}
            </button>
          ))}
        </div>
        <p class="walk-finder-count" role="status">
          {FINDER_CATEGORIES[cat]} {list.length}종
        </p>
        {!list.length ? (
          empty
        ) : (
          <ul class="walk-finder-list">
            {list.map((k, i) => {
              const t = TYPES[k],
                d = defaultPreset(k);
              return (
                <li key={k} data-type={k}>
                  <span class="walk-finder-thumb">{thumb(k)}</span>
                  <span class="walk-finder-name">
                    <strong>{t.name}</strong>
                    <small>{FINDER_CATEGORIES[t.category]}</small>
                  </span>
                  <span class="walk-finder-sizes" role="group" aria-label={`${t.name} 크기`}>
                    {t.presets.map((p, n) => (
                      <button
                        type="button"
                        key={p.label}
                        class={n === d ? 'is-default' : ''}
                        data-finder-first={i === 0 && n === d ? '' : undefined}
                        aria-label={`${t.name} ${p.label} ${size(p.dims)}cm 들기`}
                        onClick={() => hold(k, n)}
                      >
                        <span>{p.label}</span>
                        <span class="mono">{size(p.dims)}</span>
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <footer class="walk-finder-foot">
          크기를 누르면 그 크기로 들고 걷기로 돌아가요. 고른 가구는 아래 칸 {HOTBAR.length + 1}~
          {SLOT_COUNT}번에 남아요.
          <span>
            <kbd>Esc</kbd> 닫기
          </span>
        </footer>
      </section>
    </div>
  );
}
