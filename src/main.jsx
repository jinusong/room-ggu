import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './styles/app.css';
import { appView } from './app/navigation.js';
import { render } from 'preact';

let routeSeq = 0;
async function start() {
  const seq = ++routeSeq;
  const params = new URLSearchParams(location.search);
  const target = document.getElementById('app');
  if (appView(params) === 'design-system') {
    const { SystemPage } = await import('./design/SystemPage.jsx');
    if (seq !== routeSeq) return;
    document.title = '룸꾸 디자인 시스템';
    render(<SystemPage />, target);
    return;
  }
  const { App } = await import('./ui/App.jsx');
  if (seq !== routeSeq) return;
  document.title = '룸꾸 — 내 방 꾸미기';
  render(<App />, target);
}
window.addEventListener('popstate', start);
start();
