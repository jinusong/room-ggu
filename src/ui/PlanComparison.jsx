import { ComparisonTable, Disclosure } from '../design/task-components.jsx';
import { studioLink } from '../app/housing-plans.js';
import { PlanSketch } from './PlanSketch.jsx';
import { FitLink } from './FitLink.jsx';

export function PlanComparison({ plans, showSketches = true }) {
  if (plans.length < 2) return null;
  const maxW = Math.max(...plans.map((p) => p.width));
  const maxD = Math.max(...plans.map((p) => p.depth));
  const columns = plans.map((plan) => ({ key: plan.id, label: plan.type, plan }));
  return (
    <Disclosure title="주택형 비교">
      {showSketches && (
        <>
          <div class="rg-plan-sketches">
            {plans.map((plan) => (
              <figure key={plan.id}>
                <PlanSketch plan={plan} maxW={maxW} maxD={maxD} />
                <figcaption>{plan.type}</figcaption>
              </figure>
            ))}
          </div>
          <p class="rg-plan-note">
            같은 축척으로 그린 윤곽이에요. 점선은 가구를 놓을 수 있는 구역의 추정 범위예요.
          </p>
        </>
      )}
      <FitLink plans={plans} />
      <ComparisonTable
        label="주택형별 도면 비교"
        columns={columns}
        rows={[
          { label: '전용면적', cell: ({ plan }) => plan.area + ' m²' },
          {
            label: '배치 구역 추정',
            cell: ({ plan }) =>
              plan.structure.placement.w + ' × ' + plan.structure.placement.d + ' cm',
          },
          {
            label: '도면 열기',
            cell: ({ plan }) => (
              <a href={studioLink(plan)} aria-label={plan.type + ' 배치 화면 열기'}>
                {plan.type} 열기
              </a>
            ),
          },
        ]}
      />
    </Disclosure>
  );
}
