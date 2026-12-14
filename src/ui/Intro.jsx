import { useLayoutEffect, useRef } from 'preact/hooks';
import { app, closeIntro } from '../app/store.js';
import { Action } from '../design/components.jsx';
import { BrandMark } from './widgets.jsx';
import { Icon } from './icons.js';
import './intro.css';

const BASE = import.meta.env.BASE_URL;
// 세 단계는 실제 제품 화면이다(행복주택 36형 대표 구조, 가구 7개).
const STEPS = [
  {
    title: '집 만들기',
    img: 'intro/house-plan.webp',
    alt: '행복주택 36형 대표 구조의 2D 평면도. 현관·복도, 욕실, 주방·식당, 침실, 거실, 발코니',
  },
  {
    title: '내 가구 놓기',
    img: 'intro/house-3d.webp',
    alt: '같은 집을 3D로 본 모습. 침대·옷장·소파·냉장고·세탁기가 놓여 있다',
  },
  {
    title: '걸어 보기',
    img: 'intro/house-walk.webp',
    alt: '거실 구석에서 1인칭으로 본 모습. 앞에 2인 소파, 열린 문 너머로 주방의 냉장고가 보인다',
  },
];

// 첫 화면 인트로. 누구를 위한 도구인지와 무엇을 확인하는지 적고, 시작 창으로 보낸다.
export function Intro() {
  const ref = useRef(null);
  const returning = !!app.view.intro?.returning;
  useLayoutEffect(() => {
    const before = document.activeElement;
    const background = [...document.querySelectorAll('.studio-bar,.stage,.sheet')].map((node) => [
      node,
      node.inert,
    ]);
    for (const [node] of background) node.inert = true;
    ref.current?.querySelector('.intro-actions button')?.focus({ preventScroll: true });
    return () => {
      for (const [node, inert] of background) node.inert = inert;
      if (before && before !== document.body && before.isConnected)
        before.focus?.({ preventScroll: true });
    };
  }, []);
  const actions = (
    <div class="intro-actions">
      {returning ? (
        <>
          <Action onClick={() => closeIntro()}>이어서 꾸미기</Action>
          <Action variant="secondary" onClick={() => closeIntro({ start: true })}>
            새 구조로 시작
          </Action>
        </>
      ) : (
        <>
          <Action onClick={() => closeIntro({ start: true })}>
            룸 꾸미기 시작
            <Icon name="arrow-right" size={18} />
          </Action>
          <button type="button" class="link intro-skip" onClick={() => closeIntro()}>
            예시 방부터 둘러보기
          </button>
        </>
      )}
    </div>
  );
  const head = (
    <>
      <div class="intro-brand">
        <BrandMark />
        <strong>룸꾸</strong>
      </div>
      <h1 id="intro-title">침대와 책상을 놓고도 그 사이로 지날 수 있을까요?</h1>
      <p class="intro-lead">
        행복주택·원룸 입주를 앞둔 1인 가구를 위한 배치 도구예요. 이사 전에 내 가구를 놓고 직접 걸어
        보세요.
      </p>
    </>
  );
  const note = (
    <p class="intro-note">
      가입 없이 이 브라우저에 저장돼요. 평면도 사진은 기기 밖으로 보내지 않아요.
    </p>
  );
  return (
    <main ref={ref} class="intro" aria-labelledby="intro-title">
      <div class="intro-a">
        <div class="intro-copy">
          {head}
          {actions}
          {note}
        </div>
        <ol class="intro-shots" aria-label="행복주택 36형 예시로 보는 사용 순서">
          {STEPS.map((step, i) => (
            <li key={step.title} class={i === 1 ? 'is-main' : ''}>
              <img src={BASE + step.img} alt={step.alt} />
              <span class="intro-tag">{step.title}</span>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
