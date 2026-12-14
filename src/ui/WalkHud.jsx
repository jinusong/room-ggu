import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { app, stopWalk, walkHotbar, openWalkFinder, walkStatus, undo } from '../app/store.js';
import { FilmButton, FilmSetup } from './WalkFilm.jsx';
import { passageFit } from '../app/passages.js';
import { WalkPaint } from './WalkPaint.jsx';
import { HOTBAR, slotPick, SLOT_COUNT } from '../app/walk-picks.js';
import { TYPES } from '../catalog.js';
import { useThumbnails } from './use-thumbnails.js';
import { Icon } from './icons.js';
import { WalkFinder } from './WalkFinder.jsx';
import { openFromButton } from './widgets.jsx';

const size = (dims) => `${dims[0]}×${dims[2]}cm`;
const walk = () => app.scenes.three?.walkMode;

// 가구를 겨눴을 때만 필요한 조작과 치수를 짧게 보여 준다.
function Aim({ w }) {
  const h = w.hold,
    target = h || w.aim;
  if (!target) return null;
  return (
    <div class={`walk-aim ${h ? (h.ok ? 'is-hold' : 'is-hold is-bad') : ''}`} aria-live="polite">
      <div class="walk-target">
        <strong>
          {target.name} {h?.label} {h?.copy && '하나 더'}
        </strong>
        <span class="mono">{size(target.dims)}</span>
        {!h && target.room && <span>{target.room}</span>}
      </div>
      {h && (
        <span class="walk-fit">
          {h.ok
            ? `${h.room ? `${h.room}에 ` : ''}놓을 수 있어요${h.warn ? `. ${h.warn}` : ''}`
            : h.reason}
        </span>
      )}
      <span>{h ? '클릭 놓기 · R 돌리기 · Esc 취소' : '클릭 집기 · C 하나 더 · T 색'}</span>
    </div>
  );
}

function Hotbar({ w, run }) {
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
          onClick={run(openWalkFinder)}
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
          onClick={run(() => walk()?.paint())}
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
                onClick={run(() => walkHotbar(i))}
              >
                <kbd>{i + 1}</kbd>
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

function Tools({ w, close }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    walk()?.releaseInputs();
    el.showModal();
    return () => el.close();
  }, []);
  // 다음 창이 초점을 받기 전에 도구 창부터 닫는다.
  const run = (action) => () => {
    ref.current.close();
    close();
    action();
  };
  return (
    <dialog
      class="walk-tools"
      ref={ref}
      aria-label="걷기 도구"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target !== ref.current) return;
        const { left, top, right, bottom } = ref.current.getBoundingClientRect();
        if (
          event.clientX < left ||
          event.clientX > right ||
          event.clientY < top ||
          event.clientY > bottom
        )
          close();
      }}
    >
      <header>
        <h2>도구</h2>
        <button class="icon-btn" aria-label="도구 닫기" onClick={close}>
          <Icon name="x" />
        </button>
      </header>
      {!w.third && <Hotbar w={w} run={run} />}
      <div class="walk-choice">
        <button type="button" onClick={run(() => walk()?.levelView())}>
          시선 초기화
        </button>
        <button
          type="button"
          disabled={!app.history.length || !!w.hold}
          onClick={run(() => undo())}
        >
          되돌리기
        </button>
        <button type="button" disabled={!!w.hold} onClick={run(() => walkStatus({ chat: true }))}>
          상담
        </button>
      </div>
      <button
        type="button"
        class="pop-row"
        disabled={!!w.hold}
        aria-haspopup="dialog"
        onClick={run(() => walkStatus({ record: true }))}
      >
        <Icon name="video" size={17} />
        <span>동선 영상 녹화</span>
        <kbd>M</kbd>
      </button>
    </dialog>
  );
}

function Views({ w }) {
  return (
    <div class="walk-views" role="group" aria-label="시점 전환">
      {[false, true].map((third) => (
        <button
          type="button"
          key={Number(third)}
          aria-pressed={third === !!w.third}
          aria-keyshortcuts="V"
          aria-label={(third ? '3인칭' : '1인칭') + (third === !!w.third ? '' : '으로')}
          title="시점 전환 · V"
          disabled={!!w.film?.auto || !!w.hold}
          onClick={() => {
            if (third !== !!w.third) walk()?.toggleView();
          }}
        >
          <Icon name={third ? 'person-standing' : 'eye'} size={17} />
          {third ? '3인칭' : '1인칭'}
        </button>
      ))}
    </div>
  );
}

function Status({ w }) {
  const sitting = w.pose === 'sitting';
  return (
    <div class="walk-status" role="status" title={`키 ${w.height}cm`}>
      <span class="sr-only">
        {w.third ? '3인칭' : '1인칭'} {sitting ? '' : '서서 보는 중'}
      </span>
      <strong>{w.room || '준비 중'}</strong>
      {sitting && <span>{w.seat || '자리'}에 앉아 보는 중</span>}
      {w.sideways && <span>옆걸음</span>}
      {w.third && !sitting ? (
        <span
          title={
            app.state.avatar.shoulderCm
              ? '직접 입력한 어깨너비와 몸통 두께예요.'
              : '키로 추정한 모형의 너비와 두께예요.'
          }
        >
          <b class={!w.sideways ? 'walk-eye' : ''}>정면 {w.width}cm</b> ·{' '}
          <b class={w.sideways ? 'walk-eye' : ''}>옆면 {w.depth}cm</b>
        </span>
      ) : (
        <span class="walk-eye">
          눈높이 {w.eye}cm{sitting && w.stand ? ` · 서면 ${w.stand}cm` : ''}
        </span>
      )}
    </div>
  );
}

function WalkHints({ w }) {
  const sitting = w.pose === 'sitting';
  return (
    <div class="walk-hints">
      {sitting ? (
        <span>E 일어서기</span>
      ) : w.hold || w.aim ? (
        <Aim w={w} />
      ) : w.third && w.atGap ? (
        <>
          <span>W 앞으로</span>
          <span>Q {w.sideways ? '정면으로' : '옆걸음'}</span>
        </>
      ) : !w.hasWalked ? (
        <>
          <span>WASD 이동</span>
          <span>드래그 둘러보기</span>
          <span>Q {w.sideways ? '정면으로' : '옆걸음'}</span>
        </>
      ) : w.sideways ? (
        <span>Q 정면으로</span>
      ) : null}
      {w.availableSeat && !w.sideways && !(w.third && (w.atGap || w.note)) && <span>E 앉기</span>}
      {w.locked && <span>Esc 마우스 풀기</span>}
    </div>
  );
}

export function WalkHud() {
  const w = app.view.walk;
  const [popup, setPopup] = useState(null);
  useLayoutEffect(() => {
    if (!w?.width || !w.gapTarget) return;
    walkStatus({ gapTarget: null });
    walk()?.tryGap(w.gapTarget);
  }, [w?.width, w?.gapTarget]);
  if (!w) return null;
  const fit = w.gap && passageFit(w.gap.cm, w);
  const chat = w.chat && !w.film && !w.finder && !w.paint && !w.hold;
  const clear = !w.paint && !w.finder && !chat;
  const close = () => setPopup(null);
  return (
    <div
      class={`walk-hud ${w.finder ? 'is-finding' : ''} ${w.paint ? 'is-painting' : ''} ${chat ? 'is-consulting' : ''}`}
    >
      <div class="walk-screen">
        <div class="walk-banner">
          <Status w={w} />
          {clear && <Views w={w} />}
          {chat && (
            <button class="walk-btn" type="button" onClick={() => walkStatus({ chat: false })}>
              <Icon name="footprints" />
              걷기로 돌아가기
            </button>
          )}
          {clear && (
            <div class="walk-actions">
              {w.film && <FilmButton film={w.film} />}
              <button
                class="walk-btn"
                type="button"
                aria-label={(w.third ? '3인칭' : '1인칭') + ' 나가기'}
                onClick={stopWalk}
              >
                <Icon name="x" size={16} />
                나가기
              </button>
            </div>
          )}
        </div>
        {!w.third && !w.film && !w.finder && !w.paint && (
          <span class={`walk-cross ${w.aim || w.hold ? 'is-on' : ''}`} aria-hidden="true" />
        )}
        {w.note && clear && (
          <p class="walk-note" role="alert">
            {w.note}
          </p>
        )}
        {/* 가구 찾기·꾸미기를 닫고 돌아올 도구 단추는 같은 요소로 유지한다. */}
        {!chat && !w.film?.auto && (
          <div class="walk-bottom" hidden={!clear}>
            <div class="walk-context">
              {w.gap && !w.locked && (!w.aim || w.third) && (
                <button
                  type="button"
                  class="walk-gap"
                  aria-keyshortcuts="G"
                  aria-label={w.third ? '틈 앞에 서기' : '틈 보기 · 3인칭'}
                  aria-description={`${w.gap.names.join(' · ')} 사이 약 ${w.gap.cm}cm · ${fit.label}`}
                  title="가구 사이로 이동해요. 간격은 도면 기준이에요."
                  onClick={() => walk()?.tryGap()}
                >
                  <span>{w.gap.names.join(' · ')}</span>
                  <strong data-fit={fit.kind}>
                    약 {w.gap.cm}cm · {fit.label}
                  </strong>
                  {!(w.third && w.atGap) && <span>G {w.third ? '틈 앞에 서기' : '틈 보기'}</span>}
                </button>
              )}
              {!w.film && <WalkHints w={w} />}
            </div>
            {!w.locked && !w.film && (
              <div class="walk-actions">
                <button
                  id="walk-tools"
                  class="walk-btn"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={openFromButton(() => setPopup('tools'))}
                >
                  <Icon name="layout-grid" size={16} />
                  도구
                </button>
                <button
                  class="walk-btn"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={openFromButton(() => setPopup('help'))}
                >
                  <Icon name="keyboard" size={17} />
                  단축키
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {popup === 'tools' && <Tools w={w} close={close} />}
      {w.record && !!w.width && <FilmSetup close={() => walkStatus({ record: false })} />}
      {popup === 'help' && <Shortcuts close={close} />}
      {w.finder && <WalkFinder />}
      {w.paint && <WalkPaint />}
    </div>
  );
}
