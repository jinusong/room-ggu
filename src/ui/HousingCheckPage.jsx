import { HOUSING_PLANS, studioLink } from '../app/housing-plans.js';
import { HOUSING_HOME } from '../app/navigation.js';
import { HousingCheck } from './HousingCheck.jsx';
import { HousingHeader } from './HousingHeader.jsx';
import '../styles/housing.css';
import './HousingCheck.css';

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
    <div class="hp-app hg-guide">
      <HousingHeader current="check" />
      <main class="hp-check-page">
        <a
          class={`hp-check-link${plan ? ' is-plan-return' : ''}`}
          href={plan ? studioLink(plan) : HOUSING_HOME}
        >
          {plan ? '← 가구 배치로 돌아가기' : '← 공고 목록으로 돌아가기'}
        </a>
        <HousingCheck standalone />
      </main>
    </div>
  );
}
