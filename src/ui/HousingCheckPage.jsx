import { HOUSING_PLANS, studioLink } from '../app/housing-plans.js';
import { HousingCheck } from './HousingCheck.jsx';
import '../styles/housing.css';

export function HousingCheckPage() {
  const params = new URLSearchParams(location.search);
  const plan = HOUSING_PLANS.find(
    (p) =>
      p.sourceKind === 'official-drawing' &&
      p.noticeId === params.get('notice') &&
      p.type === params.get('type') &&
      p.variant === (params.get('variant') || 'default'),
  );
  return (
    <div class="hp-app">
      <main class="hp-check-page">
        <a class="hp-check-link" href={plan ? studioLink(plan) : location.pathname}>
          {plan ? '← 가구 배치로 돌아가기' : '← 공고 목록으로 돌아가기'}
        </a>
        <h1>행복주택 간편 자가진단</h1>
        <HousingCheck />
      </main>
    </div>
  );
}
