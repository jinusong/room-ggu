import { COMPLEX, HOUSING_PLANS, studioLink } from '../app/housing-plans.js';
import { Icon } from './icons.js';

export function HousingNextSteps() {
  return (
    <section class="housing-next" aria-label="공고와 가구 배치로 이어가기">
      <h4>공고를 살펴보고, 내 가구도 놓아 보세요</h4>
      <p>
        관심 공고의 자격을 확인한 뒤, 도면이 준비된 주택형에서는 침대와 책상 자리를 미리 살펴보세요.
      </p>
      <a class="btn housing-catalog-action" href={location.pathname}>
        공고 찾아보기 <Icon name="arrow-right" size={16} />
      </a>
      <details class="housing-plan-links">
        <summary>지원 도면에서 가구 배치 체험하기</summary>
        <p>
          {COMPLEX} · 16A / 26A
          <br />
          접수 종료된 공고의 지원 도면이에요. 진단 결과에 따른 자격·주택형 추천이 아니에요.
        </p>
        <div>
          {HOUSING_PLANS.map((plan) => (
            <a key={plan.type} class="btn" href={studioLink(plan.type)}>
              {plan.type} · {plan.area}㎡ 가구 놓기 <Icon name="arrow-right" size={16} />
            </a>
          ))}
        </div>
      </details>
    </section>
  );
}
