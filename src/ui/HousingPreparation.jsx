import { useId } from 'preact/hooks';
import { housingPreparationItems, PREPARATION_CHECKED_AT } from '../app/housing-preparation.js';
import { HOUSING_NOTICE } from '../app/housing.js';
import { Action, StatusTag } from '../design/components.jsx';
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
  const id = useId();
  const items = housingPreparationItems(answers);
  const count = items.filter((item) => checked[item.id]).length;
  return (
    <section class="housing-preparation" aria-labelledby={headingId}>
      <div class="housing-preparation-heading">
        <h4 id={headingId} tabIndex={-1}>
          내 상황에 맞는 준비 체크리스트
        </h4>
        <StatusTag role="status" tone={count === items.length ? 'success' : 'neutral'}>
          {count} / {items.length} 확인
        </StatusTag>
      </div>
      <p>공고와 이사 준비를 위한 메모예요. 필수 제출서류 목록은 신청할 공고를 따르세요.</p>
      {['공고 확인', '증빙 준비', '입주 준비'].map((group) => (
        <fieldset key={group}>
          <legend>{group}</legend>
          {items
            .filter((item) => item.group === group)
            .map((item) => (
              <label key={item.id} class={checked[item.id] ? 'is-checked' : ''}>
                <input
                  type="checkbox"
                  checked={!!checked[item.id]}
                  aria-describedby={`${id}-${item.id}`}
                  onChange={(e) => onCheck(item.id, e.currentTarget.checked)}
                />
                <span>
                  <strong>{item.title}</strong>
                  <small id={`${id}-${item.id}`}>{item.detail}</small>
                </span>
              </label>
            ))}
        </fieldset>
      ))}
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
