import { app, stopWalk, walkSit, walkHotbar, openWalkFinder } from '../app/store.js';
import { FilmButton } from './WalkFilm.jsx';
import { WalkPaint } from './WalkPaint.jsx';
import { HOTBAR, slotPick, SLOT_COUNT } from '../app/walk-picks.js';
import { TYPES } from '../catalog.js';
import { useThumbnails } from './use-thumbnails.js';
import { Icon } from './icons.js';
import { WalkFinder } from './WalkFinder.jsx';

const size = (dims) => `${dims[0]}×${dims[2]}cm`;
const slotKey = (p) => p?.key || p?.id;

// 조준점 아래 안내. 바라본 가구, 들고 있는 가구와 놓을 수 있는지를 2D와 같은 말로 알린다.
function Aim({ w }) {
  if (w.hold) {
    const h = w.hold;
    return (
      <div class={`walk-aim is-hold ${h.ok ? 'is-ok' : 'is-bad'}`}>
        <strong>
          {h.name}
          {h.label && <span class="walk-aim-label">{h.label}</span>}
          {h.copy && <span class="walk-aim-label">하나 더</span>}{' '}
          <span class="mono">{size(h.dims)}</span>
        </strong>
        <span>
          {h.ok
            ? `${h.room ? `${h.room}에 ` : ''}놓을 수 있어요${h.warn ? `. ${h.warn}` : ''}`
            : h.reason}
        </span>
        <span class="walk-aim-keys">
          <kbd>F</kbd> 놓기 <kbd>R</kbd> 돌리기 <kbd>Esc</kbd> 원래대로
        </span>
      </div>
    );
  }
  if (w.aim)
    return (
      <div class="walk-aim">
        <strong>
          {w.aim.name} <span class="mono">{size(w.aim.dims)}</span>
        </strong>
        {w.aim.room && <span>{w.aim.room}</span>}
        <span class="walk-aim-keys">
          <kbd>F</kbd> 집기 <kbd>C</kbd> 하나 더 <kbd>T</kbd> 색 <kbd>Del</kbd> 빼기
        </span>
      </div>
    );
  return null;
}

// 아래 칸: 1~6 기본 가구, 7~9 가구 찾기로 최근에 고른 가구, 끝에 가구 찾기.
function Hotbar({ w }) {
  const recent = app.view.walkRecent || [];
  const held = w.hold?.fresh ? w.hold.key : null;
  const slots = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const p = slotPick(i, recent);
    if (p) slots.push([i, p]);
  }
  const thumbs = useThumbnails(slots.map(([, p]) => p.type));
  return (
    <div class="walk-bar" role="group" aria-label="새 가구 들기">
      {slots.map(([i, p]) => (
        <button
          type="button"
          key={slotKey(p)}
          class={`${held === slotKey(p) ? 'is-held' : ''} ${i >= HOTBAR.length ? 'is-recent' : ''}`}
          aria-pressed={held === slotKey(p)}
          aria-label={i >= HOTBAR.length ? `${p.name} ${p.label} ${size(p.dims)}` : undefined}
          title={i >= HOTBAR.length ? `${p.name} ${p.label} ${size(p.dims)}` : undefined}
          onClick={() => walkHotbar(i)}
        >
          <kbd>{i + 1}</kbd>
          <span class="walk-bar-thumb" aria-hidden="true">
            {thumbs?.get(p.type) ? (
              <img src={thumbs.get(p.type)} alt="" />
            ) : (
              <Icon name={TYPES[p.type]?.icon || 'armchair'} size={18} />
            )}
          </span>
          <strong>{p.name}</strong>
          {i >= HOTBAR.length && <small>{p.label}</small>}
        </button>
      ))}
      <button
        type="button"
        class="walk-bar-find"
        aria-haspopup="dialog"
        aria-expanded={!!w.finder}
        onClick={() => openWalkFinder()}
      >
        <kbd>B</kbd>
        <Icon name="search" size={16} />
        <strong>가구 찾기</strong>
      </button>
      <button
        type="button"
        class="walk-bar-find"
        aria-haspopup="dialog"
        aria-expanded={!!w.paint}
        onClick={() => app.scenes.three?.walkMode?.paint()}
      >
        <kbd>T</kbd>
        <Icon name="palette" size={16} />
        <strong>꾸미기</strong>
      </button>
    </div>
  );
}

export function WalkHud() {
  const w = app.view.walk;
  if (!w) return null;
  const walk = () => app.scenes.three?.walkMode;
  const sitting = w.pose === 'sitting';
  const pose = w.pose === 'sitting' ? `${w.seat || '자리'}에 앉아 보는 중` : '서서 보는 중';
  return (
    <div class={`walk-hud ${w.finder ? 'is-finding' : ''} ${w.paint ? 'is-painting' : ''}`}>
      <div class="walk-banner">
        <div class="walk-status" role="status">
          <Icon name="footprints" size={16} />
          <strong>{w.third ? '3인칭' : '1인칭'}</strong>
          {w.room && <span>{w.room}</span>}
          <span>{w.sideways ? '옆걸음' : pose}</span>
          <span class={sitting ? 'walk-seated-height' : undefined}>키 {w.height}cm</span>
          {w.third && !sitting ? (
            <span class="walk-eye">
              모형 <b class={w.sideways ? '' : 'current'}>정면 {w.width}cm</b> ·{' '}
              <b class={w.sideways ? 'current' : ''}>옆면 {w.depth}cm</b>
            </span>
          ) : (
            <span class="walk-eye">
              눈높이 {w.eye}cm{w.pose === 'sitting' && w.stand ? ` · 서면 ${w.stand}cm` : ''}
            </span>
          )}
        </div>
        {!w.finder && !w.paint && (
          <div class="walk-switches">
            {w.width && <FilmButton film={w.film} />}
            {!w.film?.auto && (
              <>
                {!sitting && (
                  <button
                    type="button"
                    class="walk-btn"
                    aria-keyshortcuts="Q"
                    aria-pressed={!!w.sideways}
                    onClick={() => walk()?.toggleSide()}
                  >
                    <kbd>Q</kbd>
                    {w.sideways ? '정면으로' : '옆걸음'}
                  </button>
                )}
                <button
                  type="button"
                  class="walk-btn"
                  aria-keyshortcuts="V"
                  onClick={() => walk()?.toggleView()}
                >
                  <kbd>V</kbd>
                  {w.third ? '1인칭으로' : '3인칭으로'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {!w.third && !w.film && (
        <>
          <span class={`walk-cross ${w.aim || w.hold ? 'is-on' : ''}`} aria-hidden="true" />
          <div aria-live="polite">
            <Aim w={w} />
          </div>
        </>
      )}
      {w.note && (
        <p class="walk-note" role="alert">
          {w.note}
        </p>
      )}
      {!w.third && !w.film && <Hotbar w={w} />}
      {!w.film?.auto && (
        <>
          {w.gap && (
            <div class="walk-gap">
              <div>
                <strong>{w.gap.names.join(' · ')}</strong>
                <span>도면상 간격 약 {w.gap.cm}cm</span>
              </div>
              <button
                type="button"
                class="walk-btn"
                aria-keyshortcuts="G"
                onClick={() => walk()?.tryGap()}
              >
                <kbd>G</kbd>틈 앞에 서기
              </button>
            </div>
          )}
          <div class="walk-keys" aria-label="조작법">
            <div>
              <b>걷기</b>
              <span>
                <kbd>W</kbd>
                <kbd>A</kbd>
                <kbd>S</kbd>
                <kbd>D</kbd> 걷기
              </span>
              {!w.sideways && (
                <span>
                  <kbd>Shift</kbd> 빨리
                </span>
              )}
              <span>{w.locked ? '마우스로 둘러보기' : '화면을 끌어 둘러보기'}</span>
              <span>
                <kbd>←</kbd>
                <kbd>→</kbd> 돌기
              </span>
              <span>
                <kbd>E</kbd> 앉기·일어서기
              </span>
            </div>
            {!w.third && !w.film && (
              <div>
                <b>편집</b>
                <span>
                  <kbd>F</kbd>
                  {w.locked ? ' 또는 누르기' : ''} 집기·놓기
                </span>
                <span>
                  <kbd>R</kbd> 돌리기
                </span>
                <span>
                  <kbd>C</kbd> 하나 더
                </span>
                <span>
                  <kbd>T</kbd> 꾸미기
                </span>
                <span>
                  <kbd>Del</kbd> 빼기
                </span>
                <span>
                  <kbd>Esc</kbd> {w.hold ? '원래대로' : w.locked ? '마우스 풀기' : '나가기'}
                </span>
              </div>
            )}
          </div>
          <div class="walk-actions">
            <button type="button" class="walk-btn" onClick={walkSit}>
              {w.pose === 'sitting' ? '일어서기' : '앞의 자리에 앉기'}
            </button>
            <button type="button" class="walk-btn is-exit" onClick={stopWalk}>
              <Icon name="x" size={16} />
              {w.third ? '3인칭 나가기' : '1인칭 나가기'}
            </button>
          </div>
        </>
      )}
      {w.finder && <WalkFinder />}
      {w.paint && <WalkPaint />}
    </div>
  );
}
