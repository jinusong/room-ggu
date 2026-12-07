import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './styles/app.css';
import { HOUSING_FEATURES } from './app/housing-features.js';
import { appView } from './app/navigation.js';
import { render } from 'preact';

let routeSeq = 0;
async function openRoomEditor(plan, items, current) {
  const route = location.href,
    seq = routeSeq;
  const [{ App }, store] = await Promise.all([import('./ui/App.jsx'), import('./app/store.js')]);
  if (!current() || location.href !== route || seq !== routeSeq) return;
  const error = store.applyHousingPlan(plan.id, items);
  if (error) throw Error(error);
  routeSeq++;
  history.pushState(null, '', '?editor=free');
  document.title = '룸꾸 — 내 방 꾸미기';
  const target = document.getElementById('app');
  render(<App />, target);
  target.querySelector('main')?.focus({ preventScroll: true });
}

async function start() {
  const seq = ++routeSeq;
  const params = new URLSearchParams(location.search);
  const view = appView(params, HOUSING_FEATURES);
  const target = document.getElementById('app');
  // 기존 모델 설정 링크는 자유 편집기를 직접 가리킨다.
  if (view === 'design-system') {
    const { SystemPage } = await import('./design/SystemPage.jsx');
    if (seq !== routeSeq) return;
    document.title = '룸꾸 디자인 시스템';
    render(<SystemPage />, target);
  } else if (view === 'room') {
    const { App } = await import('./ui/App.jsx');
    if (seq !== routeSeq) return;
    document.title = '룸꾸 — 내 방 꾸미기';
    render(<App />, target);
  } else if (view === 'furniture-fit') {
    const { FurnitureFitPage } = await import('./ui/FurnitureFitPage.jsx');
    if (seq !== routeSeq) return;
    document.title = '룸꾸 — 내 가구로 주택형 비교';
    render(<FurnitureFitPage key={seq} sharedHash={location.hash} />, target);
  } else if (view === 'housing-check') {
    const { HousingCheckPage } = await import('./ui/HousingCheckPage.jsx');
    if (seq !== routeSeq) return;
    document.title = '룸꾸 — 행복주택 간편 자가진단';
    render(<HousingCheckPage />, target);
  } else {
    const { HousingNotices } = await import('./ui/HousingNotices.jsx');
    if (seq !== routeSeq) return;
    document.title = '룸꾸 — 행복주택 모집공고';
    const requested =
      params.has('notice') || params.has('type')
        ? {
            notice: params.get('notice'),
            type: params.get('type'),
            variant: params.get('variant') || 'default',
          }
        : null;
    render(
      <HousingNotices
        requested={requested}
        initialPlansOnly={!requested && params.get('scope') === 'plans'}
        onOpenEditor={openRoomEditor}
      />,
      target,
    );
  }
}
window.addEventListener('popstate', start);
start();
