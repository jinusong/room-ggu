import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { app, closeFilm } from '../app/store.js';
import { filmClock, PAN_SECONDS } from '../walk-film.js';
import { Icon } from './icons.js';
import { useMenu } from './widgets.jsx';

export function FilmButton({ film }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const menu = useMenu(ref, open && !film, setOpen);
  const start = (auto) => {
    menu.close(true);
    app.scenes.three?.walkMode?.toggleFilm(auto);
  };
  useLayoutEffect(() => {
    if (film && open) setOpen(false);
  }, [film, open]);
  return (
    <div class="walk-film" ref={ref} onKeyDown={menu.onKeyDown}>
      <button
        type="button"
        id="walk-record"
        class="walk-btn"
        aria-keyshortcuts="M"
        {...(film ? { onClick: () => app.scenes.three?.walkMode?.toggleFilm() } : menu.trigger)}
      >
        {film ? (
          <>
            <span class="film-dot" />
            <span class="mono">
              {filmClock(film.seconds)}
              {film.auto && ' / ' + filmClock(PAN_SECONDS)}
            </span>
            녹화 끝내기 <kbd>M</kbd>
          </>
        ) : (
          <>
            <Icon name="video" size={17} />
            영상 녹화
            <Icon name="chevron-down" size={14} />
          </>
        )}
      </button>
      {open && !film && (
        <div class="popover" role="menu" aria-label="영상 녹화">
          <button class="pop-row" role="menuitem" onClick={() => start(false)}>
            <Icon name="footprints" size={16} />
            <span>직접 걸으며 녹화</span>
            <kbd>M</kbd>
          </button>
          <button class="pop-row" role="menuitem" onClick={() => start(true)}>
            <Icon name="rotate-cw" size={16} />
            <span>제자리 한 바퀴</span>
            <small>{PAN_SECONDS}초</small>
          </button>
          <hr />
          <p>3D 화면만 소리 없이 녹화해요.</p>
        </div>
      )}
    </div>
  );
}

export function FilmReview({ film }) {
  const dialog = useRef(null);
  const [url, setUrl] = useState('');
  useLayoutEffect(() => {
    const el = dialog.current;
    const src = URL.createObjectURL(film.blob);
    setUrl(src);
    el.showModal();
    return () => {
      el.close();
      URL.revokeObjectURL(src);
      document.querySelector('#walk-record')?.focus({ preventScroll: true });
    };
  }, [film]);
  return (
    <dialog
      ref={dialog}
      class="film-review"
      role="dialog"
      aria-labelledby="film-title"
      onCancel={(e) => {
        e.preventDefault();
        closeFilm();
      }}
    >
      <header>
        <h2 id="film-title">{film.auto ? '제자리 한 바퀴' : '걸어 본 동선'}</h2>
        <button type="button" class="btn icon-only" aria-label="미리보기 닫기" onClick={closeFilm}>
          <Icon name="x" size={20} />
        </button>
      </header>
      <video src={url || undefined} controls playsInline muted aria-label="녹화한 3D 화면" />
      <footer>
        <p>닫으면 이 영상은 사라져요.</p>
        <a
          class="btn primary"
          href={url}
          download={'룸꾸-' + (film.auto ? '한바퀴.' : '동선.') + film.ext}
        >
          <Icon name="download" size={17} />
          영상 저장 · {film.ext.toUpperCase()}
        </a>
      </footer>
    </dialog>
  );
}
