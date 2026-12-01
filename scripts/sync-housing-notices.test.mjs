import test from 'node:test';
import assert from 'node:assert/strict';
import { collectNotices, parseNoticePage, parsePreparedNotice } from './sync-housing-notices.mjs';
import { S12_NOTICE_ID } from '../src/app/housing-plans.js';

const total = (count, rows) =>
  `<p class="bbs_total">전체 <strong>${count}</strong>건</p><table><thead><tr><th>공고명</th><th>마감일</th><th>상태</th></tr></thead><tbody>${rows}</tbody></table>`;
const row = (id) =>
  `<tr><td>1</td><td>행복주택</td><td><a class="wrtancInfoBtn" data-id1="${id}" data-id2="03" data-id3="06" data-id4="10">서울 정정 &amp; 추가 모집 <em>1일전</em></a></td><td>서울특별시</td><td></td><td>2026.11.30</td><td>2026.12.15</td><td>정정공고중</td></tr>`;
const prepared = `<input name="panId" value="${S12_NOTICE_ID}"><div class="bbs_ViewA"><h3>과천 공고</h3><ul class="bbsV_data"><li><strong>유형</strong>행복주택</li><li><strong>공고상태</strong>접수마감</li><li><strong>공고일</strong>2026.10.28</li></ul></div><li class="w100">소재지 : 경기도 과천시</li><label id="sta_acpDt">2026.11.10 ~ 2026.11.12</label><table><caption>주택형 안내</caption><tbody><tr><th>16A형(청년)</th><td>16.98</td></tr><tr><th>26B형(청년)</th><td>26.89</td></tr><tr><th>26A형(청년)</th><td>26.56</td></tr></tbody></table>`;

test('LH 검색 결과가 비어 있는 경우와 응답 형식이 바뀐 경우를 구별한다', () => {
  assert.deepEqual(parseNoticePage(total(0, '')), { count: 0, notices: [] });
  assert.throws(() => parseNoticePage('<h1>점검 중</h1>'));
  assert.throws(() =>
    parseNoticePage(total(1, row('123').replace('data-id4="10"', 'data-id4="07"'))),
  );
});
test('공고의 고유 주소와 정정 상태를 유지하고 날짜 꼬리표를 지운다', () => {
  const {
    notices: [entry],
  } = parseNoticePage(total(1, row('100')));
  assert.equal(entry.title, '서울 정정 & 추가 모집');
  assert.equal(entry.status, '정정공고중');
  assert.equal(entry.deadline, '2026-12-15');
  assert.equal(new URL(entry.url).searchParams.get('panId'), '100');
});
test('준비된 도면은 공고 번호·주택형·면적이 확인된 경우만 연결한다', () => {
  assert.deepEqual(parsePreparedNotice(prepared).types, ['16A']);
  assert.throws(() => parsePreparedNotice(prepared.replace(S12_NOTICE_ID, '1111')));
});
test('LH 목록을 끝까지 읽고 마감된 배치 공고는 한 번만 보존한다', async () => {
  const first = Array.from({ length: 100 }, (_, i) => row(String(i + 1))).join('');
  const result = await collectNotices(async (url) => {
    const link = new URL(url);
    if (link.pathname.endsWith('Info.do')) return prepared;
    return link.searchParams.get('currPage') === '2'
      ? total(101, row(S12_NOTICE_ID))
      : total(101, first);
  });
  assert.equal(result.notices.length, 101);
  assert.deepEqual(result.notices.find((n) => n.id === S12_NOTICE_ID).types, ['16A']);
  await assert.rejects(() => collectNotices(async () => total(2, row('1'))), /건수/);
});
