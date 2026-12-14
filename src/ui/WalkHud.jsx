import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  app,
  stopWalk,
  walkSit,
  walkHotbar,
  openWalkFinder,
  walkStatus,
  undo,
} from '../app/store.js';
import { FilmButton } from './WalkFilm.jsx';
import { WalkPaint } from './WalkPaint.jsx';
import { HOTBAR, slotPick, SLOT_COUNT } from '../app/walk-picks.js';
import { TYPES } from '../catalog.js';
import { useThumbnails } from './use-thumbnails.js';
import { Icon } from './icons.js';
import { WalkFinder } from './WalkFinder.jsx';
import { openFromButton } from './widgets.jsx';

const size = (dims) => `${dims[0]}×${dims[2]}cm`;
const walk = () => app.scenes.three?.walkMode;
const motions = [
  ['tl', 'rotate-ccw', '왼쪽으로 돌기', '좌회전', 'ArrowLeft'],
  ['f', 'arrow-up', '앞으로 걷기', '앞으로', 'W'],
  ['tr', 'rotate-cw', '오른쪽으로 돌기', '우회전', 'ArrowRight'],
  ['l', 'arrow-left', '왼쪽으로 이동', '왼쪽', 'A'],
  ['b', 'arrow-down', '뒤로 걷기', '뒤로', 'S'],
  ['r', 'arrow-right', '오른쪽으로 이동', '오른쪽', 'D'],
];

function Movement({ sitting }) {
  const cancel = (event) => walk()?.endPress(event.pointerId, false);
  return (
    <section class="walk-movement" aria-label="이동">
      <div class="walk-label">
        <strong>{sitting ? '둘러보기' : '이동'}</strong>
        <small>{sitting ? '화면을 끌어 둘러보세요' : '끌어 둘러보기 · 꾹 눌러 걷기'}</small>
      </div>
      <div class="walk-pad">
        {motions.map(([key, icon, name, label, shortcut]) => (
          <button
            type="button"
            key={key}
            aria-label={name}
            aria-keyshortcuts={shortcut}
            disabled={sitting && key.length === 1}
            class={key === 'f' ? 'is-forward' : ''}
            title={name + ' · 누르고 있으면 계속 움직여요'}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              walk()?.startPress(key, e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const b = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < b.left ||
                e.clientX > b.right ||
                e.clientY < b.top ||
                e.clientY > b.bottom
              )
                cancel(e);
            }}
            onPointerUp={(e) => walk()?.endPress(e.pointerId)}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            onClick={(e) => {
              if (e.detail !== 0) return;
              walk()?.startPress(key, 'keyboard');
              walk()?.endPress('keyboard');
            }}
          >
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

function Aim({ w }) {
  const h = w.hold,
    target = h || w.aim;
  if (!target) return null;
  return (
    <section
      class={`walk-aim ${h ? (h.ok ? 'is-hold is-ok' : 'is-hold is-bad') : ''}`}
      aria-label={h ? '들고 있는 가구' : '바라보는 가구'}
    >
      <div class="walk-target" aria-live="polite">
        <strong>
          {target.name} {h?.label} {h?.copy && '하나 더'}
        </strong>
        <span class="mono">{size(target.dims)}</span>
      </div>
      {h ? (
        <>
          <span class="walk-fit">
            {h.ok
              ? `${h.room ? `${h.room}에 ` : ''}놓을 수 있어요${h.warn ? `. ${h.warn}` : ''}`
              : h.reason}
          </span>
          <div class="walk-choice">
            <button
              type="button"
              class="is-primary"
              aria-keyshortcuts="F"
              onClick={() => walk()?.act()}
            >
              놓기
            </button>
            <button type="button" aria-keyshortcuts="R" onClick={() => walk()?.rotate()}>
              <Icon name="rotate-cw" size={16} />
              돌리기
            </button>
            <button type="button" aria-keyshortcuts="Escape" onClick={() => walk()?.cancel()}>
              취소
            </button>
          </div>
        </>
      ) : (
        <>
          {target.room && <span>{target.room}</span>}
          <div class="walk-choice">
            <button
              type="button"
              class="is-primary"
              aria-keyshortcuts="F"
              onClick={() => walk()?.act()}
            >
              집기
            </button>
            <button type="button" aria-keyshortcuts="C" onClick={() => walk()?.copy()}>
              하나 더
            </button>
            <button
              type="button"
              aria-keyshortcuts="T"
              onClick={openFromButton(() => walk()?.paint())}
            >
              색
            </button>
            <button type="button" aria-keyshortcuts="Delete" onClick={() => walk()?.remove()}>
              빼기
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Hotbar({ w }) {
  const recent = app.view.walkRecent || [];
  const held = w.hold?.fresh ? w.hold.key : null;
  const slots = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const p = slotPick(i, recent);
    if (p) slots.push([i, p]);
  }
  const thumbs = useThumbnails(slots.map(([, p]) => p.type));
  const sitting = w.pose === 'sitting';
  return (
    <div class="walk-bar" role="group" aria-label="새 가구 들기">
      <div class="walk-choice">
        <button
          type="button"
          aria-keyshortcuts="B"
          disabled={sitting || !!w.hold}
          aria-haspopup="dialog"
          aria-expanded={!!w.finder}
          onClick={openFromButton(openWalkFinder)}
        >
          <Icon name="search" size={17} />
          가구 찾기
        </button>
        <button
          type="button"
          aria-keyshortcuts="T"
          disabled={!!w.hold}
          aria-haspopup="dialog"
          aria-expanded={!!w.paint}
          onClick={openFromButton(() => walk()?.paint())}
        >
          <Icon name="palette" size={17} />
          꾸미기
        </button>
      </div>
      {!sitting && (
        <div class="walk-slots">
          {slots.map(([i, p]) => {
            const key = p.key || p.id;
            const name = [p.name, i >= HOTBAR.length && p.label, size(p.dims)]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                type="button"
                key={key}
                aria-pressed={held === key}
                aria-keyshortcuts={String(i + 1)}
                aria-label={name}
                title={name + ' · ' + (i + 1)}
                onClick={() => walkHotbar(i)}
              >
                {i >= HOTBAR.length && <kbd>{i + 1}</kbd>}
                <span class="walk-bar-thumb" aria-hidden="true">
                  {thumbs?.get(p.type) ? (
                    <img src={thumbs.get(p.type)} alt="" />
                  ) : (
                    <Icon name={TYPES[p.type]?.icon || 'armchair'} size={18} />
                  )}
                </span>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Shortcuts({ close }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    walk()?.releaseInputs();
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      class="walk-help"
      role="dialog"
      aria-labelledby="walk-help-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="walk-help-title">단축키</h2>
        <button class="icon-btn" aria-label="단축키 닫기" onClick={close}>
          <Icon name="x" />
        </button>
      </header>
      <dl>
        {[
          ['앞뒤 · 좌우 이동', 'W S · A D'],
          ['방향 돌리기 · 빨리 걷기', '← → · Shift'],
          ['시점 전환 · 옆걸음', 'V · Q'],
          ['틈 앞에 서기 · 앉기', 'G · E'],
          ['녹화 시작 · 끝내기', 'M'],
          ['가구 찾기 · 꾸미기', 'B · T'],
          ['기본 가구 · 최근 가구', '1~6 · 7~9'],
          ['집기와 놓기 · 돌리기', 'F · R'],
          ['하나 더 · 빼기', 'C · Delete'],
          ['취소 · 나가기', 'Esc'],
        ].map(([name, keys]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <kbd>{keys}</kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p>가구 편집은 1인칭에서 해요. 화면 가운데 점을 가구에 맞춰 보세요.</p>
      {walk()?.el.requestPointerLock && (
        <button
          class="walk-btn"
          onClick={() => {
            close();
            walk()?.lockMouse();
          }}
        >
          <Icon name="mouse" size={17} />
          마우스 잠금 · Esc로 풀기
        </button>
      )}
    </dialog>
  );
}

function WalkPanel({ w, help }) {
  const sitting = w.pose === 'sitting';
  const busy = !!w.film?.auto;
  return (
    <aside class="walk-panel" aria-label="걷기 조작판">
      <header>
        <h2>
          <Icon name="footprints" size={20} />
          걸어 보기
        </h2>
        <button
          class="walk-btn"
          type="button"
          aria-label={(w.third ? '3인칭' : '1인칭') + ' 나가기'}
          onClick={stopWalk}
        >
          <Icon name="x" size={16} />
          나가기
        </button>
      </header>
      <div class="walk-panel-body">
        <div class="walk-views" role="group" aria-label="시점 전환">
          {[false, true].map((third) => (
            <button
              type="button"
              key={Number(third)}
              aria-pressed={third === !!w.third}
              aria-keyshortcuts="V"
              aria-label={(third ? '3인칭' : '1인칭') + (third === !!w.third ? '' : '으로')}
              disabled={busy || !!w.hold}
              onClick={() => {
                if (third !== !!w.third) walk()?.toggleView();
              }}
            >
              <Icon name={third ? 'person-standing' : 'eye'} size={18} />
              {third ? '3인칭' : '1인칭'}
            </button>
          ))}
        </div>
        {busy ? (
          <p class="walk-auto">지금 자리에서 한 바퀴 돌고 있어요.</p>
        ) : (
          <>
            <Movement sitting={sitting} />
            <div class="walk-choice walk-poses">
              <button type="button" onClick={() => walk()?.levelView()}>
                시선 초기화
              </button>
              {!sitting && (
                <button
                  type="button"
                  disabled={!!w.hold}
                  aria-keyshortcuts="Q"
                  aria-pressed={!!w.sideways}
                  onClick={() => walk()?.toggleSide()}
                >
                  {w.sideways ? '정면으로' : '옆걸음'}
                </button>
              )}
              <button
                type="button"
                disabled={!sitting && !w.availableSeat}
                title={
                  sitting
                    ? '일어서기'
                    : w.availableSeat
                      ? w.availableSeat + '에 앉기'
                      : '의자, 소파, 침대 가까이에서 바라보세요'
                }
                aria-keyshortcuts="E"
                aria-label={sitting ? '일어서기' : '앞의 자리에 앉기'}
                onClick={walkSit}
              >
                {sitting ? '일어서기' : '앉기'}
              </button>
            </div>
            {w.gap && (
              <div class="walk-gap">
                <div
                  class="walk-gap-label"
                  title="도면상 가구 간격이에요. 모형의 정면 너비와 옆면 두께는 키로 추정해요."
                >
                  <span>{w.gap.names.join(' · ')}</span>
                  <strong>약 {w.gap.cm}cm</strong>
                </div>
                {w.third && (
                  <div class="walk-comparison">
                    <span class={!w.sideways ? 'current' : ''}>정면 {w.width}cm</span>
                    <span class={w.sideways ? 'current' : ''}>옆면 {w.depth}cm</span>
                  </div>
                )}
                <button type="button" aria-keyshortcuts="G" onClick={() => walk()?.tryGap()}>
                  <Icon name="scan" size={17} />
                  {w.third ? '틈 앞에 서기' : '틈 확인 · 3인칭'}
                </button>
              </div>
            )}
            {!w.third && !w.film && <Hotbar w={w} />}
          </>
        )}
      </div>
      <footer>
        {!w.film && (
          <button
            type="button"
            title="실행 취소"
            disabled={!app.history.length || !!w.hold}
            onClick={() => undo()}
          >
            <Icon name="undo-2" size={16} />
            되돌리기
          </button>
        )}
        <button type="button" disabled={busy} aria-haspopup="dialog" onClick={openFromButton(help)}>
          <Icon name="keyboard" size={16} />
          단축키
        </button>
        {!w.film && (
          <button type="button" disabled={!!w.hold} onClick={() => walkStatus({ chat: true })}>
            <Icon name="message-square" size={16} />
            상담
          </button>
        )}
      </footer>
    </aside>
  );
}

export function WalkHud() {
  const w = app.view.walk;
  const [help, setHelp] = useState(false);
  if (!w) return null;
  const sitting = w.pose === 'sitting';
  const chat = w.chat && !w.film && !w.finder && !w.paint && !w.hold;
  return (
    <div
      class={`walk-hud ${w.finder ? 'is-finding' : ''} ${w.paint ? 'is-painting' : ''} ${chat ? 'is-consulting' : ''}`}
    >
      <div class="walk-screen">
        <div class="walk-banner">
          <div class="walk-status" role="status">
            <div>
              <strong>{w.third ? '3인칭' : '1인칭'}</strong> <span>{w.room || '준비 중'}</span>
            </div>
            <div>
              <span>
                {sitting
                  ? `${w.seat || '자리'}에 앉아 보는 중`
                  : w.sideways
                    ? '옆걸음'
                    : '서서 보는 중'}
              </span>
              {!sitting && <span>키 {w.height}cm</span>}
              {w.third && !sitting ? (
                <span class="walk-eye">
                  모형 {w.sideways ? '옆면 ' + w.depth : '정면 ' + w.width}cm
                </span>
              ) : (
                <span class="walk-eye">
                  눈높이 {w.eye}cm{sitting && w.stand ? ` · 서면 ${w.stand}cm` : ''}
                </span>
              )}
            </div>
          </div>
          {!w.finder &&
            !w.paint &&
            (chat ? (
              <button class="walk-btn" type="button" onClick={() => walkStatus({ chat: false })}>
                <Icon name="footprints" />
                걷기 조작
              </button>
            ) : (
              w.width && !w.hold && <FilmButton film={w.film} />
            ))}
        </div>
        {!w.third && !w.film && !w.finder && !w.paint && (
          <>
            <span class={`walk-cross ${w.aim || w.hold ? 'is-on' : ''}`} aria-hidden="true" />
            {!chat && <Aim w={w} />}
          </>
        )}
        {w.note && !w.finder && !w.paint && (
          <p class="walk-note" role="alert">
            {w.note}
          </p>
        )}
        {w.locked && <span class="walk-locked">Esc로 마우스 풀기</span>}
      </div>
      {!chat && <WalkPanel w={w} help={() => setHelp(true)} />}
      {help && <Shortcuts close={() => setHelp(false)} />}
      {w.finder && <WalkFinder />}
      {w.paint && <WalkPaint />}
    </div>
  );
}
