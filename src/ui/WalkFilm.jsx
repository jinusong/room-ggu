import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { app, closeFilm } from '../app/store.js';
import { filmClock, PAN_SECONDS } from '../walk-film.js';
import { Icon } from './icons.js';
export function FilmButton({ film }) {
  return (
    <button
      type="button"
      id="walk-record"
      class="walk-btn"
      aria-keyshortcuts="M"
      onClick={() => app.scenes.three?.walkMode?.toggleFilm()}
    >
      <span class="film-dot" />
      <span class="mono">
        {filmClock(film.seconds)}
        {film.auto && ' / ' + filmClock(PAN_SECONDS)}
      </span>
      녹화 끝내기
    </button>
  );
}

export function FilmSetup({ close }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    app.scenes.three?.walkMode?.releaseInputs();
    el.showModal();
    return () => el.close();
  }, []);
  const start = (auto) => {
    dialog.current.close();
    close();
    app.scenes.three?.walkMode?.toggleFilm(auto);
  };
  return (
    <dialog
      ref={dialog}
      class="walk-tools walk-film"
      aria-label="동선 영상 녹화"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>동선 영상 녹화</h2>
        <button class="icon-btn" aria-label="녹화 설정 닫기" onClick={close}>
          <Icon name="x" />
        </button>
      </header>
      <button type="button" class="pop-row" onClick={() => start(false)}>
        <Icon name="footprints" size={17} />
        <span>직접 걸으며 녹화</span>
        <kbd>M</kbd>
      </button>
      <button type="button" class="pop-row" onClick={() => start(true)}>
        <Icon name="rotate-cw" size={17} />
        <span>제자리 한 바퀴</span>
        <small>{PAN_SECONDS}초</small>
      </button>
      <p>3D 화면만 소리 없이 녹화해요.</p>
    </dialog>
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
      const target = document.getElementById('walk-tools') ?? document.getElementById('walk-start');
      target?.focus({ preventScroll: true });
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
