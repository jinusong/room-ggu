import { cleanFurnitureNotes, NOTE_FURNITURE } from './housing-furniture-notes.js';
import { HOUSING_BASE_YEAR, HOUSING_NOTICE } from './housing.js';
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const STATUS = { met: '입력 기준 충족', review: '추가 확인', fail: '미충족' };

// 금액·생년월일·지역·항목 상세(detail)를 내보내지 않는다. 다운로드는 사용자가 직접 누를 때만 한다.
export function preparationMemo({
  date,
  referenceDate,
  result,
  items = [],
  checked = {},
  furniture = [],
}) {
  const notes = cleanFurnitureNotes(furniture);
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>룸꾸 입주 준비 메모</title>
<style>body{font:14px/1.7 system-ui,sans-serif;color:#292d26;max-width:760px;margin:32px auto;padding:0 24px}h1{font-size:26px}h2{font-size:18px;margin-top:24px}li{margin:8px 0;break-inside:avoid}small,p{color:#5e6459}strong{font-weight:600}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:8px;border-bottom:1px solid #d6d7ca}@media print{body{margin:0;font:12px/1.45 system-ui,sans-serif;padding:0}h1{font-size:20px;margin:0 0 8px}h2{font-size:14px;margin:12px 0 4px}p{margin:6px 0}ul{margin:4px 0;padding-left:18px}li{margin:3px 0}td,th{padding:4px}@page{size:A4;margin:14mm}}</style>
<h1>룸꾸 입주 준비 메모</h1><p>${escape(date || '')} · 브라우저에서 인쇄하거나 PDF로 저장하세요.</p>
<p>기본 조건 기준일 ${escape(referenceDate || '미입력')} · ${HOUSING_BASE_YEAR}년 기본 기준</p>
<p>신청 자격·당첨 가능성·서류 심사 결과를 확정하는 문서가 아닙니다. 실제 신청은 해당 공고를 확인하세요. 생년월일·소득·자산·지역 입력값은 포함하지 않았습니다.</p>
<h2>기본 조건 확인</h2><p>${STATUS[result?.status] || '추가 확인'}</p><ul>${(result?.checks || []).map((c) => `<li>${escape(c.label)} — ${STATUS[c.status] || '추가 확인'}</li>`).join('')}</ul>
${items.length ? `<h2>준비 체크리스트</h2><ul>${items.map((i) => `<li><strong>${checked[i.id] ? '☑' : '☐'} ${escape(i.title)}</strong><br><small>${escape(i.detail)}</small></li>`).join('')}</ul><p>체크 완료는 신청 자격이나 서류 심사 완료를 뜻하지 않습니다. 필수서류 목록은 공고를 따르세요.</p>` : ''}
${notes.length ? `<h2>가져갈 가구 치수</h2><table><thead><tr><th>가구</th><th>가로</th><th>깊이</th></tr></thead><tbody>${notes.map((n) => `<tr><td>${NOTE_FURNITURE.find((i) => i.type === n.type).name}</td><td>${n.width} cm</td><td>${n.depth} cm</td></tr>`).join('')}</tbody></table>` : ''}
<h2>도면에서 확인할 것</h2><p>침대·책상 자리와 출입구를 확인하세요. 룸꾸 도면의 실내 치수는 추정값입니다. 구매·이사 전에는 현장에서 다시 재세요.</p><p><a href="${escape(HOUSING_NOTICE.sources.lhGuide.url)}">LH 기본 자격 안내</a> · ${escape(HOUSING_NOTICE.baseCheckedAt)} 확인</p></html>`;
}
