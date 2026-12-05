import { useId, useState } from 'preact/hooks';
import { housingPreparationItems, PREPARATION_CHECKED_AT } from '../app/housing-preparation.js';
import { HOUSING_NOTICE } from '../app/housing.js';
import './HousingPreparation.css';

export function HousingPreparation({ answers }) {
  const [checked, setChecked] = useState({});
  const id = useId();
  const items = housingPreparationItems(answers);
  const count = items.filter((item) => checked[item.id]).length;
  return (
    <section class="housing-preparation" aria-labelledby={id}>
      <div class="housing-preparation-heading">
        <h4 id={id}>내 상황에 맞는 준비 체크리스트</h4>
        <span role="status">
          {count} / {items.length} 확인
        </span>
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
                  onChange={(e) => setChecked({ ...checked, [item.id]: e.currentTarget.checked })}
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
      <p class="housing-preparation-memory">
        체크 표시는 이 결과 화면에서만 유지돼요. 답변을 수정하거나 새로고침하면 초기화돼요.
      </p>
      <a href={HOUSING_NOTICE.sources.lhGuide.url} target="_blank" rel="noreferrer">
        LH 기본 자격 안내 ↗
      </a>
      <small class="housing-preparation-date">
        안내 확인 {PREPARATION_CHECKED_AT} · 룸꾸 준비 항목
      </small>
    </section>
  );
}
