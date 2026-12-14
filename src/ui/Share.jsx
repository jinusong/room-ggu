import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Action, Notice } from '../design/components.jsx';
import { spaces, footprint } from '../data.js';
import { houseLayout } from '../house-geometry.js';
import { createShareURL, decodeShareHash, shareLayout, validateShareLayout } from '../app/share.js';
import { Icon } from './icons.js';
import './share.css';

function LayoutPreview({ state }) {
  const list = spaces(state);
  const layout = useMemo(() => houseLayout(state), [state]);
  const left = Math.min(...layout.rooms.map((r) => r.bounds.left)) - 0.4;
  const top = Math.min(...layout.rooms.map((r) => r.bounds.top)) - 0.4;
  const width = Math.max(...layout.rooms.map((r) => r.bounds.right)) - left + 0.4;
  const depth = Math.max(...layout.rooms.map((r) => r.bounds.bottom)) - top + 0.4;
  const font = Math.max(width, depth) * 0.032;
  return (
    <svg
      class="share-plan"
      viewBox={`${left} ${top} ${width} ${depth}`}
      role="img"
      aria-label="공유할 배치 평면도"
    >
      {layout.rooms.map((r) => (
        <rect
          key={r.roomId}
          class="share-plan-room"
          x={r.bounds.left}
          y={r.bounds.top}
          width={r.room.w}
          height={r.room.d}
        />
      ))}
      {list.flatMap((r) => {
        const at = state.floorplan.positions[r.roomId];
        return r.items.map((a) => {
          const f = footprint(a);
          return (
            <rect
              key={`${r.roomId}-${a.id}`}
              class="share-plan-item"
              x={at.x + a.x - f.w / 2}
              y={at.z + a.z - f.d / 2}
              width={f.w}
              height={f.d}
              style={{ fill: a.color }}
            />
          );
        });
      })}
      {layout.walls.map((w, i) => (
        <line
          key={i}
          class="share-plan-wall"
          x1={w.axis === 'x' ? w.at : w.start}
          x2={w.axis === 'x' ? w.at : w.end}
          y1={w.axis === 'x' ? w.start : w.at}
          y2={w.axis === 'x' ? w.end : w.at}
        />
      ))}
      {layout.windows.map((w, i) => (
        <line
          key={i}
          class="share-plan-window"
          x1={w.x - (w.vertical ? 0 : w.width / 2)}
          x2={w.x + (w.vertical ? 0 : w.width / 2)}
          y1={w.z - (w.vertical ? w.width / 2 : 0)}
          y2={w.z + (w.vertical ? w.width / 2 : 0)}
        />
      ))}
      {layout.rooms.map((r) => (
        <text
          key={r.roomId}
          class="share-plan-name"
          x={(r.bounds.left + r.bounds.right) / 2}
          y={(r.bounds.top + r.bounds.bottom) / 2}
          fontSize={font}
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name}
        </text>
      ))}
    </svg>
  );
}

export function ShareDialog({ state, hash = null, onClose, onApply }) {
  const dialog = useRef(null);
  const linkField = useRef(null);
  const copySeq = useRef(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [copying, setCopying] = useState(false);
  const [applying, setApplying] = useState(false);
  const incoming = hash !== null;
  useLayoutEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement;
    el.showModal();
    el.focus({ preventScroll: true });
    return () => {
      copySeq.current++;
      el.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    let cancelled = false;
    copySeq.current++;
    setResult(null);
    setError('');
    setCopyStatus('');
    setApplying(false);
    const prepare = async () => {
      try {
        if (incoming) {
          const layout = await decodeShareHash(hash);
          if (!cancelled) setResult({ layout });
        } else {
          const layout = validateShareLayout(shareLayout(state));
          const url = await createShareURL(state);
          if (!cancelled) setResult({ layout, url });
        }
      } catch (e) {
        if (!cancelled)
          setError(e.message || '배치 링크를 준비하지 못했어요. 닫은 뒤 다시 열어 주세요.');
      }
    };
    prepare();
    return () => {
      cancelled = true;
      copySeq.current++;
    };
  }, [hash]);
  const copy = async () => {
    if (!result?.url || copying) return;
    const seq = ++copySeq.current;
    setCopying(true);
    setCopyStatus('');
    try {
      if (!navigator.clipboard?.writeText) throw Error('clipboard unavailable');
      await navigator.clipboard.writeText(result.url);
      if (seq === copySeq.current) setCopyStatus('링크를 복사했어요.');
    } catch {
      if (seq === copySeq.current) {
        setCopyStatus('자동 복사가 막혀 있어요. 링크를 선택해 직접 복사해 주세요.');
        linkField.current?.focus();
        linkField.current?.select();
      }
    } finally {
      if (seq === copySeq.current) setCopying(false);
    }
  };
  const apply = async () => {
    if (!result || applying) return;
    setApplying(true);
    try {
      await onApply(result.layout);
    } catch (e) {
      setError(e.message || '배치를 열지 못했어요. 지금 배치는 그대로 두었어요.');
      setApplying(false);
    }
  };
  const list = result ? spaces(result.layout) : [];
  const onKeyDown = (e) => {
    e.stopPropagation();
    if (e.key !== 'Tab') return;
    const controls = [
      ...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled), [href]'),
    ];
    const first = controls[0];
    const last = controls.at(-1);
    if (
      e.shiftKey &&
      (document.activeElement === first || document.activeElement === dialog.current)
    ) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };
  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      class="share-dialog"
      aria-labelledby="share-title"
      aria-describedby="share-description"
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header class="share-head">
        <h2 id="share-title">{incoming ? '링크로 받은 배치' : '배치 링크 공유'}</h2>
        <button type="button" class="btn icon-only" aria-label="배치 링크 닫기" onClick={onClose}>
          <Icon name="x" size={20} />
        </button>
      </header>
      <div class="share-content">
        <p id="share-description">
          {incoming
            ? '미리 본 뒤 열어 주세요. 지금 배치는 열기 전까지 그대로예요.'
            : '링크를 받은 사람이 같은 배치를 열고 고칠 수 있어요.'}
        </p>
        <div class="share-status" role="status" aria-live="polite">
          {!result && !error
            ? incoming
              ? '배치 링크를 확인하는 중이에요.'
              : '배치 링크를 준비하는 중이에요.'
            : ''}
        </div>
        {error && (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        )}
        {result && (
          <>
            <LayoutPreview state={result.layout} />
            <p class="share-summary">
              공간 {list.length}개 <span aria-hidden="true">·</span> 가구{' '}
              {list.reduce((n, r) => n + r.items.length, 0)}개 <span aria-hidden="true">·</span>{' '}
              바닥 합계 {Number(list.reduce((n, r) => n + r.room.w * r.room.d, 0).toFixed(1))}㎡
            </p>
            {!incoming && (
              <>
                <p class="share-privacy">
                  방·가구 이름과 치수도 공유돼요. 이름에 개인정보가 없는지 확인하세요.
                  대화·사진·체형 설정은 빠져요.
                </p>
                <label class="share-link-label">
                  공유 링크
                  <input
                    ref={linkField}
                    type="text"
                    readOnly
                    value={result.url}
                    spellCheck={false}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </label>
                <p class="share-copy-status" role="status" aria-live="polite">
                  {copyStatus}
                </p>
              </>
            )}
            {incoming && (
              <p class="share-privacy">열면 지금 배치를 바꿔요. 실행 취소로 되돌릴 수 있어요.</p>
            )}
          </>
        )}
      </div>
      <footer class="share-actions">
        <Action variant="secondary" onClick={onClose}>
          {incoming ? '지금 배치 유지' : '닫기'}
        </Action>
        {incoming ? (
          <Action disabled={!result || !!error || applying} onClick={apply}>
            {applying ? '여는 중…' : '이 배치 열기'}
          </Action>
        ) : (
          <Action disabled={!result || copying} onClick={copy}>
            <Icon name="copy" size={17} />
            {copying ? '복사 중…' : '링크 복사'}
          </Action>
        )}
      </footer>
    </dialog>
  );
}
