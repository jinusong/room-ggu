import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'preact/hooks';
import * as store from '../app/store.js';
import { app } from '../app/store.js';
import { StudioBar } from './Workspace.jsx';
import { Intro } from './Intro.jsx';
import { Stage } from './Stage.jsx';
import { Sheet } from './Sheet.jsx';
import { ModelIsland } from './ModelIsland.jsx';
import { StartDialog } from './StartDialog.jsx';
import { Inspection } from './Inspection.jsx';
import { ShareDialog } from './Share.jsx';
import { Icon } from './icons.js';
import { isPhotoFile } from '../photo-input.js';
import { DESKTOP_WIDTH, ITEM_DIRECTIONS, isComposingKey } from '../ui-input.js';

function useStore() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(
    () =>
      store.subscribe((kind) => {
        if (kind !== 'move') force();
      }),
    [],
  );
}

// 모바일 키보드가 올라오면 보이는 영역 높이에 맞춰 입력창을 그 위에 둔다.
function useViewport() {
  const [mobile, setMobile] = useState(() => innerWidth < DESKTOP_WIDTH);
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => {
      const h = vv?.height || innerHeight;
      document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
      document.documentElement.style.setProperty('--vv-top', `${Math.round(vv?.offsetTop || 0)}px`);
      document.documentElement.toggleAttribute('data-compact-viewport', h < 320);
      setMobile(innerWidth < DESKTOP_WIDTH);
      if (innerWidth < DESKTOP_WIDTH && app.view.walk) store.stopWalk();
      if (
        innerWidth < DESKTOP_WIDTH &&
        h < 500 &&
        document.activeElement?.id === 'chat-input' &&
        app.view.sheet !== 'full'
      )
        store.setSheet('full');
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.documentElement.removeAttribute('data-compact-viewport');
    };
  }, []);
  return mobile;
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e) => {
      if (
        app.view.film ||
        app.view.walk?.film ||
        e.target?.closest?.('dialog') ||
        document.querySelector('dialog.inspection[open],dialog.share-dialog[open]') ||
        e.defaultPrevented ||
        isComposingKey(e)
      )
        return;
      if (e.key === 'Escape' && app.scenes.house?.cancelDrag()) {
        e.preventDefault();
        return;
      }
      const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        e.shiftKey ? store.redo() : store.undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault();
        store.redo();
        return;
      }
      if (typing) return;
      const row = e.target.closest?.('[data-move-item]');
      const direction = ITEM_DIRECTIONS[e.key];
      if (direction && (e.altKey || e.metaKey || e.ctrlKey)) return;
      if (row && direction) {
        e.preventDefault();
        store.nudgeItem(row.dataset.moveItem, direction, e.shiftKey);
        return;
      }
      if (e.key === 'Escape' && (app.selected || app.view.avatarBar)) {
        store.select(null);
        return;
      }
      if (
        e.target.closest?.('button,[role="radio"],[role="menu"],[role="dialog"],[role="separator"]')
      )
        return;
      if (e.key === '/') {
        e.preventDefault();
        document.getElementById('chat-input')?.focus();
        return;
      }
      if (!app.selected) return;
      if (['Delete', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        store.itemAction('delete');
      }
      if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) store.itemAction('rotate');
      if (direction) {
        e.preventDefault();
        store.nudgeItem(app.selected, direction, e.shiftKey);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

function Toast() {
  const t = app.view.toast;
  const ref = useRef(null),
    before = useRef(null);
  useLayoutEffect(() => {
    if (!t) return;
    if (ref.current?.contains(document.activeElement)) store.holdToast();
    else before.current = document.activeElement;
  }, [t?.at]);
  const releaseWhenIdle = () => {
    if (ref.current?.contains(document.activeElement) || ref.current?.matches(':hover')) return;
    store.releaseToast();
  };
  const dismiss = () => {
    const restore = ref.current?.contains(document.activeElement);
    store.dismissToast();
    if (restore && before.current?.isConnected && !before.current.closest?.('[inert]'))
      before.current.focus?.({ preventScroll: true });
  };
  return (
    <div
      ref={ref}
      id="toast"
      class={`toast ${t ? 'is-visible' : ''}`}
      role="status"
      aria-live="polite"
      title={t ? '누르면 닫혀요' : undefined}
      onPointerEnter={store.holdToast}
      onPointerLeave={releaseWhenIdle}
      onFocusCapture={store.holdToast}
      onBlurCapture={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !event.currentTarget.matches(':hover')
        )
          store.releaseToast();
      }}
      onKeyDown={(event) => {
        if (t && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }
      }}
      onClick={dismiss}
    >
      {t && (
        <>
          <span>{t.text}</span>
          <button
            type="button"
            class="icon-btn"
            aria-label="알림 닫기"
            onClick={(event) => {
              event.stopPropagation();
              dismiss();
            }}
          >
            <Icon name="x" size={16} />
          </button>
        </>
      )}
    </div>
  );
}

export function App() {
  useStore();
  const mobile = useViewport();
  useShortcuts();
  const sheetRef = useRef(null);
  const photoRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [incoming, setIncoming] = useState(() =>
    location.hash.startsWith('#layout=') ? location.hash : null,
  );
  useEffect(() => {
    const changed = () => setIncoming(location.hash.startsWith('#layout=') ? location.hash : null);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const sharing =
    (incoming || app.view.sharing) &&
    !app.view.start &&
    !app.view.inspecting &&
    !app.view.walk &&
    !app.view.film &&
    !app.view.modelAsk;
  function closeShare() {
    if (incoming) {
      if (location.hash === incoming)
        history.replaceState(history.state, '', location.pathname + location.search);
      setIncoming(null);
    }
    store.shareLayout(false);
  }
  useEffect(() => {
    store.registerPhotoInput(photoRef.current);
    store.persist();
    if (app.readError) store.toast('이전 배치를 읽지 못해 예시 방으로 열었어요.');
    // 상담 모델은 기본으로 켠다. 준비되는 동안과 쓸 수 없는 기기에서는 규칙으로 답한다.
    store.bootModel();
    window.__roomggu = {
      app,
      store,
      anchor: (id, opts) => app.scenes.house?.anchor(id, opts),
      ready: () => !!app.scenes.house,
    };
    const hide = (e) => {
      store.persist();
      if (!e.persisted) {
        app.scenes.house?.dispose();
      }
    };
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, []);
  return (
    <div
      class={`app ${mobile ? 'is-mobile' : 'is-desktop'} ${dragging ? 'is-dropping' : ''} ${
        app.ai.download || app.view.modelAsk ? 'has-island' : ''
      }`}
      onDragOver={(e) => {
        if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (sharing || app.view.inspecting) return;
        const files = [...(e.dataTransfer?.files || [])];
        const f = files.find(isPhotoFile);
        if (f) store.attachPhoto(f);
        else {
          const layout = files.find((x) => /\.json$/i.test(x.name));
          if (layout) store.importJSON(layout);
          else if (files.length) store.toast('사진이나 배치 JSON 파일을 놓아 주세요.');
        }
      }}
    >
      <StudioBar mobile={mobile} />
      <Stage mobile={mobile} sheetRef={sheetRef} />
      <Sheet mobile={mobile} sheetRef={sheetRef} />
      {dragging && (
        <div class="drop-hint" aria-hidden="true">
          <Icon name="image-plus" size={24} />
          가구 사진을 놓으면 대화에 붙어요
        </div>
      )}
      <ModelIsland />
      {app.view.start && <StartDialog />}
      {app.view.intro && !sharing && <Intro />}
      {app.view.inspecting && <Inspection mobile={mobile} />}
      {sharing && (
        <ShareDialog
          key={incoming || 'out'}
          state={app.state}
          hash={incoming}
          onClose={closeShare}
          onApply={(next) => {
            store.applySharedLayout(next);
            closeShare();
          }}
        />
      )}
      <Toast />
      <input
        id="photo-file"
        ref={photoRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          store.attachPhoto(e.currentTarget.files[0]);
          e.currentTarget.value = '';
        }}
      />
      <input
        id="layout-file"
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          store.importJSON(e.currentTarget.files[0]);
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}
