import { useLayoutEffect, useRef } from 'preact/hooks';
import { WALL_COLORS, FLOOR_COLORS, FURNITURE_COLORS } from '../catalog.js';
import { spaces } from '../data.js';
import { THEMES } from '../app/design.js';
import {
  app,
  applyHouseStyle,
  closeWalkPaint,
  undo,
  walkPaintFinish,
  walkPaintItem,
} from '../app/store.js';
import { Icon } from './icons.js';

const colorName = (list, c) => list.find(([, v]) => v === c)?.[0] || '직접 고른 색';

// 1인칭 꾸미기. 서 있는 공간의 벽·바닥, 바라본 가구, 집 전체 스타일을 바꾸고 뒤 장면에서 바로 본다.
export function WalkPaint() {
  const p = app.view.walk.paint;
  const ref = useRef(null);
  const list = spaces(app.state);
  const room = list.find((r) => r.roomId === p.roomId);
  const item = p.aim
    ? list.find((r) => r.roomId === p.aim.roomId)?.items.find((i) => i.id === p.aim.id)
    : null;
  // 그려지자마자 키를 받는다. 화면이 바쁠 때 열자마자 누른 Esc가 걷기로 넘어가지 않게 한다.
  useLayoutEffect(() => {
    const before = document.activeElement;
    ref.current?.querySelector('.swatch')?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape' || (e.code === 'KeyT' && !e.target.closest?.('input'))) {
        e.preventDefault();
        e.stopPropagation();
        closeWalkPaint();
        return;
      }
      if (e.key === 'Tab' && ref.current) {
        const all = [...ref.current.querySelectorAll('button:not(:disabled)')];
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
      queueMicrotask(() => {
        if (before && before !== document.body && before.isConnected)
          before.focus?.({ preventScroll: true });
      });
    };
  }, []);
  // 실행 취소 등으로 서 있던 공간이 사라지면 창을 닫고 다시 걷게 한다(멈춘 채 남지 않게).
  const gone = !room;
  useLayoutEffect(() => {
    if (gone) closeWalkPaint();
  }, [gone]);
  if (!room) return null;
  const swatches = (label, colors, value, pick, floor = false) => (
    <div class="swatches" role="group" aria-label={label}>
      {colors.map(([n, c]) => (
        <button
          type="button"
          key={c}
          class={`swatch ${floor ? 'is-floor' : ''} ${value === c ? 'is-active' : ''}`}
          style={{ '--swatch': c }}
          aria-label={`${label} ${n}`}
          aria-pressed={value === c}
          title={n}
          onClick={() => pick(c)}
        />
      ))}
    </div>
  );
  const r = room.room;
  return (
    <section
      ref={ref}
      class="walk-paint"
      role="dialog"
      aria-modal="false"
      aria-labelledby="walk-paint-title"
    >
      <header class="walk-paint-head">
        <h2 id="walk-paint-title">꾸미기</h2>
        <span>{room.name}에서 보는 중</span>
        <button
          type="button"
          class="walk-finder-close"
          aria-label="꾸미기 닫기"
          onClick={() => closeWalkPaint()}
        >
          <Icon name="x" size={18} />
        </button>
      </header>
      <div class="walk-paint-body">
        <section aria-labelledby="walk-paint-item">
          <h3 id="walk-paint-item">
            바라본 가구
            {item && <small>{`${item.name} · ${colorName(FURNITURE_COLORS, item.color)}`}</small>}
          </h3>
          {item ? (
            swatches(`${item.name} 색`, FURNITURE_COLORS, item.color, walkPaintItem)
          ) : (
            <p class="walk-paint-hint">
              가구를 조준점 가운데에 두고 <kbd>T</kbd>를 누르면 그 가구 색도 바꿔요.
            </p>
          )}
        </section>
        <section aria-labelledby="walk-paint-room">
          <h3 id="walk-paint-room">
            {room.name} 벽<small>{colorName(WALL_COLORS, r.wallColor)}</small>
          </h3>
          {swatches(`${room.name} 벽`, WALL_COLORS, r.wallColor, (c) =>
            walkPaintFinish('wallColor', c),
          )}
          <h3>
            {room.name} 바닥<small>{colorName(FLOOR_COLORS, r.floorColor)}</small>
          </h3>
          {swatches(
            `${room.name} 바닥`,
            FLOOR_COLORS,
            r.floorColor,
            (c) => walkPaintFinish('floorColor', c),
            true,
          )}
        </section>
        <section aria-labelledby="walk-paint-style" class="walk-paint-styles">
          <h3 id="walk-paint-style">집 전체 스타일</h3>
          <div>
            {Object.entries(THEMES).map(([key, t]) => (
              <button
                type="button"
                key={key}
                data-style={key}
                class={app.view.lastStyle === key && r.wallColor === t.wall ? 'is-last' : ''}
                onClick={() => applyHouseStyle(key)}
              >
                <span class="style-chips" aria-hidden="true">
                  <i style={{ backgroundColor: t.wall }} />
                  <i class="is-floor" style={{ backgroundColor: t.floor }} />
                  {t.colors.map((c) => (
                    <i key={c} style={{ backgroundColor: c }} />
                  ))}
                </span>
                {t.name}
              </button>
            ))}
          </div>
        </section>
      </div>
      <footer class="walk-paint-foot">
        <button type="button" class="btn" disabled={!app.history.length} onClick={() => undo()}>
          <Icon name="undo-2" size={16} />
          되돌리기
        </button>
        <span>
          누르면 바로 바뀌어요 · <kbd>Esc</kbd> 닫기
        </span>
      </footer>
    </section>
  );
}
