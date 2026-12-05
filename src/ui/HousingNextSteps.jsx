import { COMPLEX, HOUSING_PLANS, S12_NOTICE_ID, studioLink } from '../app/housing-plans.js';
import { Action } from '../design/components.jsx';
import { Icon } from './icons.js';

const examplePlans = HOUSING_PLANS.filter(
  (plan) =>
    plan.noticeId === S12_NOTICE_ID &&
    plan.sourceKind === 'official-drawing' &&
    plan.variant === 'default',
);

export function HousingPlanLinks() {
  return (
    <details class="housing-plan-links">
      <summary>지원 도면에서 가구 배치 체험하기</summary>
      <p>
        {COMPLEX} · {examplePlans.map((plan) => plan.type).join(' / ')}
        <br />
        접수 종료된 공고의 지원 도면이에요. 진단 결과에 따른 자격·주택형 추천이 아니에요.
      </p>
      <div>
        {examplePlans.map((plan) => (
          <Action key={plan.id} variant="secondary" href={studioLink(plan)}>
            {plan.type} · {plan.area}㎡ 가구 놓기 <Icon name="arrow-right" size={16} />
          </Action>
        ))}
      </div>
    </details>
  );
}

export function HousingNextSteps({ showPlanLinks = true }) {
  return (
    <section class="housing-next" aria-label="공고와 가구 배치로 이어가기">
      <h4>{showPlanLinks ? '공고를 살펴보고, 내 가구도 놓아 보세요' : '관심 공고 확인하기'}</h4>
      <p>
        {showPlanLinks
          ? '관심 공고의 자격을 확인한 뒤, 도면이 준비된 주택형에서는 침대와 책상 자리를 미리 살펴보세요.'
          : '신청 자격과 주택형별 모집 대상은 해당 공고에서 확인하세요.'}
      </p>
      <Action class="housing-catalog-action" variant="secondary" href={location.pathname}>
        공고 찾아보기 <Icon name="arrow-right" size={16} />
      </Action>
      {showPlanLinks && <HousingPlanLinks />}
    </section>
  );
}
