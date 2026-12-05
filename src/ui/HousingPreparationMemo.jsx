import { useState } from 'preact/hooks';
import { preparationMemo } from '../app/housing-preparation-memo.js';
import { Action, Notice } from '../design/components.jsx';
import { localToday } from '../app/housing.js';

export function HousingPreparationMemo({
  referenceDate,
  result,
  items,
  checked,
  furniture,
  headingId,
}) {
  const [error, setError] = useState('');
  function download() {
    let url, link;
    try {
      const date = localToday();
      url = URL.createObjectURL(
        new Blob([preparationMemo({ date, referenceDate, result, items, checked, furniture })], {
          type: 'text/html;charset=utf-8',
        }),
      );
      link = document.createElement('a');
      link.href = url;
      link.download = `룸꾸-입주준비-${date}.html`;
      document.body.appendChild(link);
      link.click();
      setError('');
    } catch {
      setError('메모 파일을 만들지 못했어요. 다시 눌러 주세요.');
    } finally {
      link?.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  return (
    <section
      class="housing-preparation-memo housing-preparation-module"
      aria-label="입주 준비 메모 내려받기"
    >
      <h4 id={headingId} tabIndex={-1}>
        입주 준비 메모로 챙겨 두세요
      </h4>
      <p>
        기본 결과의 항목명·상태와 준비 체크, 저장한 가구 치수를 담아요. 생년월일·소득·자산·지역
        입력값은 담지 않아요.
      </p>
      <Action variant="secondary" onClick={download}>
        준비 메모 내려받기
      </Action>
      <p class="housing-module-status">
        HTML 파일로 저장해요. 파일을 열어 브라우저에서 인쇄하거나 PDF로 저장하세요.
      </p>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
    </section>
  );
}
