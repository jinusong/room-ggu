import { app, stopWalk, walkSit } from '../app/store.js';
import { Icon } from './icons.js';

// 1인칭 걷기 안내. 3D 위에 겹치며 지금 자세·눈높이·있는 방과 조작법을 보여 준다.
export function WalkHud() {
  const w = app.view.walk;
  if (!w) return null;
  const pose = w.pose === 'sitting' ? `${w.seat || '자리'}에 앉아 보는 중` : '서서 보는 중';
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
      <span class="walk-cross" aria-hidden="true" />
      {w.note && (
        <p class="walk-note" role="alert">
          {w.note}
        </p>
      )}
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
          <kbd>Esc</kbd> {w.locked ? '마우스 풀기' : '나가기'}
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
