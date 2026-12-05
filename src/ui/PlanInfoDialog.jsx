import { DialogPanel, FactList } from '../design/task-components.jsx';
import { planSourceLabel } from '../app/housing-plans.js';
export function PlanInfoDialog({ plan, onClose }) {
  return (
    <DialogPanel title="도면 정보" onClose={onClose} sheet>
      <div class="hp-info-body">
        <h3>
          {plan.complexName} · {plan.type}
        </h3>
        <FactList
          facts={[
            { label: '도면 구분', value: planSourceLabel(plan) },
            { label: '전용면적', value: plan.area + ' m²' },
            { label: '도면 확인일', value: plan.checkedAt },
          ]}
        />
        <p>
          바깥 치수선은 LH 도면의 표기값이에요. 벽 두께, 설비 위치와 가구 주변의 여유 폭은 그림에서
          추정했어요. 옆에 남는 폭은 양옆의 가구, 고정 설비, 출입구 여유 공간 또는 배치 경계 중 가장
          가까운 곳까지 잰 거리예요.
        </p>
        <p>
          도면의 가구를 끌어 옮기세요. 키보드로는 방향키로 5 cm, Shift와 방향키로 25 cm씩 움직여요.
        </p>
        <a href={plan.drawing} target="_blank" rel="noreferrer">
          LH 원본 평면도 ↗
        </a>
        <a href={plan.noticeUrl} target="_blank" rel="noreferrer">
          모집공고 ↗
        </a>
      </div>
    </DialogPanel>
  );
}
