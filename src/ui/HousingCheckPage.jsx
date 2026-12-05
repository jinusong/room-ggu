import { S12_NOTICE_ID, HOUSING_PLANS, studioLink } from '../app/housing-plans.js';
import { HousingCheck } from './HousingCheck.jsx';
import '../styles/housing.css';

export function HousingCheckPage() {
  const params = new URLSearchParams(location.search);
  const plan =
    params.get('notice') === S12_NOTICE_ID &&
    HOUSING_PLANS.find((p) => p.type === params.get('type'));
  return (
    <div class="hp-app">
      <main class="hp-check-page">
        <a class="hp-check-link" href={plan ? studioLink(plan.type) : location.pathname}>
          {plan ? '← 가구 배치로 돌아가기' : '← 공고 목록으로 돌아가기'}
        </a>
        <h1>행복주택 간편 자가진단</h1>
        <HousingCheck />
      </main>
    </div>
  );
}
