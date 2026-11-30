import { HousingCheck } from './HousingCheck.jsx';
import '../styles/housing.css';

export function HousingCheckPage() {
  return (
    <div class="hp-app">
      <main class="hp-check-page">
        <a class="hp-check-link" href={location.pathname}>
          ← 가구 배치로 돌아가기
        </a>
        <h1>SH 행복주택 자가진단</h1>
        <HousingCheck />
      </main>
    </div>
  );
}
