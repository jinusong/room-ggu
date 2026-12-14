import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import * as store from '../app/store.js';
import { app } from '../app/store.js';
import { WorkspaceDesk } from './Workspace.jsx';
import { Icon } from './icons.js';
import { Thread } from './Thread.jsx';
import { Composer } from './Composer.jsx';
import { useOutside } from './widgets.jsx';

const OFF_TEXT = {
  user: '모델 꺼 둠',
  url: '모델 꺼 둠',
  'save-data': '데이터 절약 모드라 모델을 켜지 않음',
  memory: '메모리가 작아 모델을 켜지 않음',
  ask: '모델을 아직 받지 않음',
  later: '모델을 아직 받지 않음',
};
// 받은 적이 없어 꺼져 있는 상태. 켜는 단추가 내려받기를 시작한다는 것을 이름으로 알린다.
const notFetched = (ai) => ai.text === 'off' && (ai.why === 'ask' || ai.why === 'later');
// 지금 누가 답하는지. 상담 상대 이름 바로 아래에 둔다.
function Status() {
  const ai = app.ai;
  if (app.busy?.kind === 'model')
    return (
      <span class="status-line">
        <Icon name="loader-circle" size={14} className="spin" />
        문장을 해석하는 중
        <button type="button" class="link" onClick={() => store.cancelModel()}>
          멈추기
        </button>
      </span>
    );
  if (app.busy?.kind === 'vision')
    return (
      <span class="status-line">
        <Icon name="loader-circle" size={14} className="spin" />
        사진 판별 중
        <button type="button" class="link" onClick={() => store.cancelModel()}>
          취소
        </button>
      </span>
    );
  // 준비 상황은 위쪽 아일랜드가 움직임으로 보여 준다. 여기서는 오래 도는 표시 없이 글로만 알린다.
  if (ai.text === 'loading')
    return (
      <span class="status-line">
        <span class="status-dot is-loading" />
        <span class="status-text">
          상담 모델 준비 중<span class="status-extra">, 그동안 규칙으로 답해요</span>
        </span>
        <button type="button" class="link" onClick={() => store.setModelOn(false)}>
          끄기
        </button>
      </span>
    );
  if (ai.text === 'ready')
    return (
      <span class="status-line">
        <span class="status-dot is-ready" />
        <span class="status-text">{store.modelName(ai.model)}가 이 기기에서 답해요</span>
        <button type="button" class="link" onClick={() => store.openTool('ai')}>
          설정
        </button>
      </span>
    );
  const text =
    ai.text === 'unsupported'
      ? '이 브라우저는 모델을 못 써요'
      : ai.text === 'error'
        ? '모델 준비 실패'
        : OFF_TEXT[ai.why] || '모델 꺼짐';
  return (
    <span class="status-line">
      <span class={`status-dot is-${ai.text}`} />
      <span class="status-text">
        {text}
        <span class="status-extra">, 규칙으로 답해요</span>
      </span>
      <button
        type="button"
        class="link"
        onClick={() => (ai.text === 'unsupported' ? store.openTool('ai') : store.setModelOn(true))}
      >
        {ai.text === 'unsupported'
          ? '자세히'
          : ai.text === 'error'
            ? '다시 시도'
            : notFetched(ai)
              ? '모델 받기'
              : '켜기'}
      </button>
    </span>
  );
}

// 대화 열의 폭. 사용자가 끌어 맞춘 값은 이 브라우저에만 기억한다.
const WIDTH_KEY = 'room-ggu-chat-width';
// 작업대 왼쪽 경계를 끌어 폭을 조절한다. 도면 쪽에는 최소 520px을 남긴다.
const widthLimits = () => [
  360,
  Math.max(380, Math.min(Math.round(innerWidth * 0.7), innerWidth - 520)),
];
function applyWidth(px) {
  if (px) document.documentElement.style.setProperty('--chat-w', `${px}px`);
  else document.documentElement.style.removeProperty('--chat-w');
}
try {
  const saved = Number(localStorage.getItem(WIDTH_KEY));
  if (saved) applyWidth(Math.max(widthLimits()[0], Math.min(widthLimits()[1], saved)));
} catch {}
function Resizer({ sheetRef }) {
  const drag = useRef(null);
  const [, redraw] = useState(0);
  const set = (px, save = true) => {
    const [min, max] = widthLimits(),
      next = Math.round(Math.max(min, Math.min(max, px)));
    applyWidth(next);
    if (save)
      try {
        localStorage.setItem(WIDTH_KEY, String(next));
      } catch {}
    redraw((n) => n + 1);
  };
  const width = () => Math.round(sheetRef.current?.getBoundingClientRect().width || 0);
  const [metrics, setMetrics] = useState(() => ({
    min: widthLimits()[0],
    max: widthLimits()[1],
    now: 0,
  }));
  const cancel = () => {
    const d = drag.current;
    drag.current = null;
    document.documentElement.classList.remove('is-resizing');
    if (!d) return;
    if (d.css) document.documentElement.style.setProperty('--chat-w', d.css);
    else applyWidth(0);
  };
  const cancelPointer = (event) => {
    if (drag.current?.pointerId === event.pointerId) cancel();
  };
  useLayoutEffect(() => {
    const update = () => {
      const [min, max] = widthLimits(),
        now = width();
      setMetrics((old) =>
        old.min === min && old.max === max && old.now === now ? old : { min, max, now },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(sheetRef.current);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      cancel();
    };
  }, []);
  const { min, max } = metrics;
  return (
    <div
      class="sheet-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="대화 폭 조절"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={metrics.now || undefined}
      tabIndex={0}
      title="끌어서 대화 폭 조절, 두 번 누르면 기본 폭"
      onPointerDown={(e) => {
        if (e.button !== 0 || drag.current) return;
        drag.current = {
          pointerId: e.pointerId,
          x: e.clientX,
          w: width(),
          css: document.documentElement.style.getPropertyValue('--chat-w'),
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.documentElement.classList.add('is-resizing');
      }}
      onPointerMove={(e) => {
        const current = drag.current;
        if (current?.pointerId === e.pointerId) set(current.w + current.x - e.clientX, false);
      }}
      onPointerUp={(e) => {
        if (drag.current?.pointerId !== e.pointerId) return;
        drag.current = null;
        document.documentElement.classList.remove('is-resizing');
        set(width());
      }}
      onPointerCancel={cancelPointer}
      onLostPointerCapture={cancelPointer}
      onDblClick={() => {
        applyWidth(0);
        try {
          localStorage.removeItem(WIDTH_KEY);
        } catch {}
        redraw((n) => n + 1);
      }}
      onKeyDown={(e) => {
        const next = {
          ArrowLeft: width() + 24,
          ArrowRight: width() - 24,
          Home: min,
          End: max,
        }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        set(next);
      }}
    />
  );
}

const SNAPS = ['peek', 'half', 'full'];

export function Sheet({ mobile, sheetRef }) {
  const [panel, setPanel] = useState(null);
  const deskFocus = useRef(null);
  const latestId = app.thread.at(-1)?.id;
  // 구조를 열거나 직접 편집한 기록만 있으면 작업대를 유지한다. 상담을 시작하면 대화를 보여 준다.
  const eventsOnly = app.thread.every((turn) => turn.role === 'event');
  const desk = !latestId || (panel?.id === latestId ? panel.desk : eventsOnly);
  const [confirmClear, setConfirmClear] = useState(false);
  const clearRef = useRef(null),
    clearTrigger = useRef(null),
    clearCancel = useRef(null);
  const closeClear = (restore = false) => {
    setConfirmClear(false);
    if (restore) clearTrigger.current?.focus({ preventScroll: true });
  };
  useOutside(clearRef, (event) => closeClear(event?.key === 'Escape'), confirmClear);
  useLayoutEffect(() => {
    if (confirmClear) clearCancel.current?.focus({ preventScroll: true });
  }, [confirmClear]);
  useEffect(() => {
    if (!app.thread.length) setConfirmClear(false);
  }, [app.thread.length]);
  const drag = useRef(null);
  const collapsed = !mobile && app.view.collapsed && !app.view.walk?.chat;
  const snap = app.view.sheet;
  const onHandleDown = (e) => {
    if (e.button !== 0 || drag.current) return;
    const el = sheetRef.current;
    drag.current = {
      pointerId: e.pointerId,
      y: e.clientY,
      h: el.getBoundingClientRect().height,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 4) d.moved = true;
    if (!d.moved) return;
    const el = sheetRef.current;
    const headerHeight = el.parentElement
      .querySelector('.studio-bar')
      .getBoundingClientRect().height;
    const limit = Math.max(80, (window.visualViewport?.height || innerHeight) - headerHeight - 52);
    el.style.height = `${Math.max(Math.min(150, limit), Math.min(limit, d.h + dy))}px`;
    el.classList.add('is-dragging');
  };
  const onHandleUp = (e) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    const el = sheetRef.current;
    if (!el) return;
    el.classList.remove('is-dragging');
    if (!d.moved) {
      store.setSheet(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length]);
      return;
    }
    const h = el.getBoundingClientRect().height / (window.visualViewport?.height || innerHeight);
    el.style.height = '';
    store.setSheet(h < 0.36 ? 'peek' : h < 0.75 ? 'half' : 'full');
  };
  const clearHandle = () => {
    drag.current = null;
    sheetRef.current?.classList.remove('is-dragging');
    if (sheetRef.current) sheetRef.current.style.height = '';
  };
  const cancelHandle = (event) => {
    if (drag.current?.pointerId === event.pointerId) clearHandle();
  };
  useLayoutEffect(() => {
    if (mobile) return clearHandle;
  }, [mobile]);
  const lastAssistant = [...app.thread].reverse().find((t) => t.role === 'assistant');
  return (
    <aside
      ref={sheetRef}
      class={`sheet ${mobile ? 'is-mobile' : 'is-desktop'} ${collapsed ? 'is-collapsed' : ''}`}
      data-snap={mobile ? snap : undefined}
      aria-label="룸꾸 상담"
    >
      {mobile && (
        <button
          class="sheet-handle"
          aria-label={snap === 'full' ? '대화 줄이기' : '대화 넓히기'}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={cancelHandle}
          onLostPointerCapture={cancelHandle}
          onClick={(event) => {
            if (event.detail === 0) store.setSheet(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length]);
          }}
        >
          <span />
        </button>
      )}
      <header class="sheet-head">
        <Icon name={desk ? 'layers' : 'message-square'} size={20} />
        <div class="chat-id">
          <span class="chat-name">
            <strong>{desk ? '내 방 작업대' : '방 꾸미기 상담'}</strong>
          </span>
          <Status />
        </div>
        <div class="sheet-actions">
          {latestId && (
            <button class="desk-switch" onClick={() => setPanel({ id: latestId, desk: !desk })}>
              {desk ? (eventsOnly ? '기록 보기' : '상담 보기') : '작업대'}
            </button>
          )}
          <button
            class="icon-btn"
            aria-label="상담 모델 선택"
            title="상담 모델 선택"
            onClick={() => store.openTool('ai')}
          >
            <Icon name="cpu" />
          </button>
          {app.thread.length > 0 && (!eventsOnly || !desk) && (
            <div
              class="clear-wrap"
              ref={clearRef}
              onBlurCapture={(event) => {
                // WebKit은 마우스로 단추를 누를 때 relatedTarget 없이 초점을 뺀다.
                // 바깥 클릭은 useOutside가 맡고, 여기서는 실제로 옮겨 간 초점만 따른다.
                if (
                  confirmClear &&
                  event.relatedTarget &&
                  !event.currentTarget.contains(event.relatedTarget)
                )
                  closeClear();
              }}
            >
              <button
                ref={clearTrigger}
                class="icon-btn"
                aria-label="새 대화"
                title="새 대화"
                aria-expanded={confirmClear}
                onClick={() => setConfirmClear(!confirmClear)}
              >
                <Icon name="square-pen" />
              </button>
              {confirmClear && (
                <div class="clear-confirm" role="group" aria-label="대화 기록 삭제 확인">
                  <p>대화 기록과 미배치 초안을 지워요. 방에 놓은 가구는 남아요.</p>
                  <div class="clear-actions">
                    <button ref={clearCancel} class="btn small" onClick={() => closeClear(true)}>
                      취소
                    </button>
                    <button
                      class="btn small"
                      onClick={() => {
                        setConfirmClear(false);
                        store.clearThread();
                        requestAnimationFrame(() => document.getElementById('chat-input')?.focus());
                      }}
                    >
                      대화 지우기
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {!mobile && (
            <button
              class="icon-btn"
              aria-label={collapsed ? '대화 펼치기' : '대화 접기'}
              title={collapsed ? '대화 펼치기' : '대화 접기'}
              onClick={() =>
                app.view.walk?.chat
                  ? store.walkStatus({ chat: false })
                  : store.setCollapsed(!collapsed)
              }
            >
              <Icon name={collapsed ? 'panel-right-open' : 'panel-right-close'} />
            </button>
          )}
        </div>
      </header>
      {(collapsed || (mobile && snap === 'peek')) && lastAssistant && (
        <button
          class="collapsed-last"
          onClick={() => (mobile ? store.setSheet('half') : store.setCollapsed(false))}
        >
          <span>{lastAssistant.text}</span>
          <Icon name="chevron-up" size={16} />
        </button>
      )}
      {!collapsed &&
        (desk ? (
          <WorkspaceDesk focusRequest={deskFocus} lastEvent={eventsOnly && app.thread.at(-1)} />
        ) : (
          <Thread focusRequest={deskFocus} />
        ))}
      <Composer
        showCatalog={!desk}
        onFocusChange={(f) => {
          if (mobile && f) {
            if ((window.visualViewport?.height || innerHeight) < 500) store.setSheet('full');
            else if (snap === 'peek') store.setSheet('half');
          }
        }}
      />
      {!mobile && !collapsed && <Resizer sheetRef={sheetRef} />}
    </aside>
  );
}
