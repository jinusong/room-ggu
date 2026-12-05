import { PreparationItems } from './PreparationItems.jsx';
import { housingPreparationItems, PREPARATION_CHECKED_AT } from '../app/housing-preparation.js';
import { HOUSING_NOTICE } from '../app/housing.js';
import { Action } from '../design/components.jsx';
import './HousingPreparation.css';

export function HousingPreparation({
  answers,
  checked,
  onCheck,
  onClear,
  clearLabel,
  memoryNote,
  headingId,
}) {
  const items = housingPreparationItems(answers);
  const count = items.filter((item) => checked[item.id]).length;
  return (
    <section class="housing-preparation" aria-labelledby={headingId}>
      <PreparationItems
        heading={
          <h4 id={headingId} tabIndex={-1}>
            내 상황에 맞는 준비 체크리스트
          </h4>
        }
        description="공고와 이사 준비를 위한 메모예요. 필수 제출서류 목록은 신청할 공고를 따르세요."
        items={items}
        checked={checked}
        onCheck={onCheck}
      />
      {count === items.length && (
        <p class="housing-note">
          준비 항목을 모두 확인했어요. 체크 완료는 신청 자격이나 서류 심사 완료를 뜻하지 않아요.
        </p>
      )}
      <p class="housing-preparation-memory">{memoryNote}</p>
      <Action variant="quiet" onClick={onClear}>
        {clearLabel}
      </Action>
      <a href={HOUSING_NOTICE.sources.lhGuide.url} target="_blank" rel="noreferrer">
        LH 기본 자격 안내 ↗
      </a>
      <small class="housing-preparation-date">
        안내 확인 {PREPARATION_CHECKED_AT} · 룸꾸 준비 항목
      </small>
    </section>
  );
}
