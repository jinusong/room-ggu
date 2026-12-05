import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './styles/app.css';
import { HOUSING_FEATURES } from './app/housing-features.js';
import { render } from 'preact';

const params = new URLSearchParams(location.search);
async function start() {
  const target = document.getElementById('app');
  // 기존 모델 설정 링크는 자유 편집기를 직접 가리킨다.
  if (params.get('view') === 'design-system') {
    const { SystemPage } = await import('./design/SystemPage.jsx');
    document.title = '룸꾸 디자인 시스템';
    render(<SystemPage />, target);
  } else if (params.get('editor') === 'free' || params.has('model')) {
    const { App } = await import('./ui/App.jsx');
    document.title = '룸꾸 — 자유 편집기';
    render(<App />, target);
  } else if (params.get('tool') === 'furniture-fit' && HOUSING_FEATURES.furnitureBridge) {
    const { FurnitureFitPage } = await import('./ui/FurnitureFitPage.jsx');
    document.title = '룸꾸 — 내 가구로 주택형 비교';
    render(<FurnitureFitPage />, target);
  } else if (params.get('tool') === 'housing') {
    const { HousingCheckPage } = await import('./ui/HousingCheckPage.jsx');
    document.title = '룸꾸 — 행복주택 간편 자가진단';
    render(<HousingCheckPage />, target);
  } else {
    const { HousingNotices } = await import('./ui/HousingNotices.jsx');
    document.title = '룸꾸 — 행복주택 모집공고';
    const requested =
      params.has('notice') || params.has('type')
        ? {
            notice: params.get('notice'),
            type: params.get('type'),
            variant: params.get('variant') || 'default',
          }
        : null;
    render(<HousingNotices requested={requested} />, target);
  }
}
start();
