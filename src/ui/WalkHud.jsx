import { app, stopWalk, walkSit, walkHotbar } from '../app/store.js';
import { pickById } from '../app/start-plans.js';
import { HOTBAR } from '../walk-three.js';
import { Icon } from './icons.js';

const size = (dims) => `${dims[0]}×${dims[2]}cm`;
const SLOTS = HOTBAR.map((id) => pickById(id));

// 조준점 아래 안내. 바라본 가구, 들고 있는 가구와 놓을 수 있는지를 2D와 같은 말로 알린다.
function Aim({ w }) {
  if (w.hold) {
    const h = w.hold;
    return (
      <div class={`walk-aim is-hold ${h.ok ? 'is-ok' : 'is-bad'}`}>
        <strong>
          {h.name} <span class="mono">{size(h.dims)}</span>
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
          <kbd>F</kbd> 집기 <kbd>Del</kbd> 빼기
        </span>
      </div>
    );
  return null;
}

export function WalkHud() {
  const w = app.view.walk;
  if (!w) return null;
  const pose = w.pose === 'sitting' ? `${w.seat || '자리'}에 앉아 보는 중` : '서서 보는 중';
  const holding = w.hold?.fresh ? w.hold.name : null;
  return (
    <div class="walk-hud">
      <div class="walk-status" role="status">
        <Icon name="footprints" size={16} />
        <strong>1인칭</strong>
        {w.room && <span>{w.room}</span>}
        <span>{pose}</span>
        <span>키 {w.height}cm</span>
        <span class="walk-eye">
          눈높이 {w.eye}cm{w.pose === 'sitting' && w.stand ? ` · 서면 ${w.stand}cm` : ''}
        </span>
      </div>
      <span class={`walk-cross ${w.aim || w.hold ? 'is-on' : ''}`} aria-hidden="true" />
      <div aria-live="polite">
        <Aim w={w} />
      </div>
      {w.note && (
        <p class="walk-note" role="alert">
          {w.note}
        </p>
      )}
      <div class="walk-bar" role="group" aria-label="새 가구 들기">
        {SLOTS.map((p, i) => (
          <button
            type="button"
            key={p.id}
            class={holding === p.name ? 'is-held' : ''}
            aria-pressed={holding === p.name}
            onClick={() => walkHotbar(i)}
          >
            <kbd>{i + 1}</kbd>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      <div class="walk-keys" aria-label="조작법">
        <span>
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> 걷기
        </span>
        <span>
          <kbd>Shift</kbd> 빨리
        </span>
        <span>{w.locked ? '마우스로 둘러보기' : '화면을 누르거나 끌어 둘러보기'}</span>
        <span>
          <kbd>←</kbd>
          <kbd>→</kbd> 돌기
        </span>
        <span>
          <kbd>E</kbd> 앉기·일어서기
        </span>
        <span>
          <kbd>F</kbd>
          {w.locked ? ' 또는 누르기' : ''} 집기·놓기
        </span>
        <span>
          <kbd>Esc</kbd> {w.hold ? '원래대로' : w.locked ? '마우스 풀기' : '나가기'}
        </span>
      </div>
      <div class="walk-actions">
        <button type="button" class="walk-btn" onClick={walkSit}>
          {w.pose === 'sitting' ? '일어서기' : '앞의 자리에 앉기'}
        </button>
        <button type="button" class="walk-btn is-exit" onClick={stopWalk}>
          <Icon name="x" size={16} />
          1인칭 나가기
        </button>
      </div>
    </div>
  );
}
