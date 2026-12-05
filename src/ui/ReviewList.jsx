import { useState } from 'preact/hooks';
import { ReviewRow, ScopeBar } from '../design/task-components.jsx';
import { Notice } from '../design/components.jsx';

const statusName = { met: '입력 기준 충족', fail: '미충족 항목 있음', review: '추가 확인 필요' };
const tones = { met: 'success', fail: 'danger', review: 'warning' };

export function ReviewList({ checks, canEdit, onEdit }) {
  const [pending, setPending] = useState(false);
  const open = checks.filter((check) => check.status !== 'met');
  const visible = pending ? open : checks;
  return (
    <>
      <ScopeBar
        label="항목별 결과 범위"
        value={pending}
        onChange={setPending}
        options={[
          { value: false, label: '전체 항목' },
          { value: true, label: `확인할 항목 ${open.length}개` },
        ]}
      />
      {visible.length ? (
        <ul class="housing-checklist rg-review-list">
          {visible.map((check) => (
            <ReviewRow
              key={check.label}
              title={check.label}
              status={statusName[check.status]}
              tone={tones[check.status]}
              detail={check.detail}
              actionLabel={check.label + ' 답변 수정'}
              onEdit={
                check.status !== 'met' && canEdit(check.label)
                  ? () => onEdit(check.label)
                  : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <Notice role="status" tone="neutral">
          이 범위에서 확인할 항목이 없어요.
        </Notice>
      )}
    </>
  );
}
