import { ComparisonTable, Disclosure } from '../design/task-components.jsx';
import { studioLink } from '../app/housing-plans.js';
import { polylinePath, doorPath } from '../app/housing-plan-schema.js';

export function PlanComparison({ plans }) {
  if (plans.length < 2) return null;
  const maxW = Math.max(...plans.map((p) => p.width));
  const maxD = Math.max(...plans.map((p) => p.depth));
  const columns = plans.map((plan) => ({ key: plan.id, label: plan.type, plan }));
  return (
    <Disclosure title="주택형 비교">
      <div class="rg-plan-sketches">
        {plans.map((plan) => (
          <figure key={plan.id}>
            <svg viewBox={`-18 -18 ${maxW + 36} ${maxD + 36}`} aria-hidden="true">
              <path
                d={polylinePath(plan.structure.outline, true)}
                fill="var(--rg-surface)"
                stroke="var(--rg-text-muted)"
                stroke-width="6"
              />
              {plan.structure.fixed.map(({ id, box }) => (
                <rect
                  key={id}
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.d}
                  fill="var(--rg-border)"
                  stroke="var(--rg-control-border)"
                  stroke-width="3"
                />
              ))}
              {plan.structure.walls.map((points, index) => (
                <path
                  key={index}
                  d={polylinePath(points)}
                  fill="none"
                  stroke="var(--rg-text-muted)"
                  stroke-width="6"
                />
              ))}
              {plan.structure.doors.map((door) => (
                <path
                  key={door.id}
                  d={doorPath(door)}
                  fill="none"
                  stroke="var(--rg-text-muted)"
                  stroke-width="3"
                />
              ))}
              <rect
                x={plan.structure.placement.x}
                y={plan.structure.placement.y}
                width={plan.structure.placement.w}
                height={plan.structure.placement.d}
                stroke="var(--rg-action)"
                stroke-dasharray="12 9"
                stroke-width="5"
                fill="var(--rg-action-soft)"
              />
            </svg>
            <figcaption>{plan.type}</figcaption>
          </figure>
        ))}
      </div>
      <p class="rg-plan-note">
        같은 축척으로 그린 윤곽이에요. 점선은 가구를 놓을 수 있는 구역의 추정 범위예요.
      </p>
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
