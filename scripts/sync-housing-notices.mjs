// LH가 공개한 게시판 표와 주택형 표를 읽는다. 원본 구조가 달라지면 이전 파일을 보존한다.
import { load } from 'cheerio';
import { writeFile, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HOUSING_PLANS, NOTICE, NOTICE_LIST, S12_NOTICE_ID } from '../src/app/housing-plans.js';

const clean = (s) => s.replace(/\s+/g, ' ').trim();
function date(text) {
  if (!/^\d{4}\.\d{2}\.\d{2}$/.test(text)) throw Error('LH 날짜 형식을 확인해 주세요.');
  return text.replaceAll('.', '-');
}

export function parseNoticePage(html) {
  const $ = load(html);
  const table = $('table').filter((_, el) => {
    const headers = $(el)
      .find('thead th')
      .map((_, th) => clean($(th).text()))
      .get();
    return headers.includes('공고명') && headers.includes('마감일') && headers.includes('상태');
  });
  const count = clean($('.bbs_total strong').first().text()).replaceAll(',', '');
  if (table.length !== 1 || !/^\d+$/.test(count)) throw Error('LH 공고 목록 표를 확인해 주세요.');
  const notices = [];
  for (const row of table.find('tbody tr').toArray()) {
    if (Number(count) === 0) break;
    const cells = $(row).children('td');
    const entry = cells.find('a.wrtancInfoBtn');
    const [id, system, category, kind] = [1, 2, 3, 4].map((n) => entry.attr('data-id' + n));
    if (
      !/^\d+$/.test(id ?? '') ||
      !/^\d+$/.test(system ?? '') ||
      category !== '06' ||
      kind !== '10' ||
      clean(cells.eq(1).text()) !== '행복주택'
    )
      throw Error('LH 행복주택 공고 식별자가 달라졌습니다.');
    const titleNode = entry.clone();
    titleNode.find('em').remove();
    const title = clean(titleNode.text());
    const region = clean(cells.eq(3).text()),
      status = clean(cells.eq(7).text());
    if (!title || !region || !status) throw Error('LH 공고의 필수 항목이 비어 있습니다.');
    const detail = new URL(NOTICE);
    detail.search = new URLSearchParams({
      mi: '1026',
      panId: id,
      ccrCnntSysDsCd: system,
      uppAisTpCd: category,
      aisTpCd: kind,
    });
    const deadline = clean(cells.eq(6).text());
    notices.push({
      id,
      title,
      region,
      status,
      posted: date(clean(cells.eq(5).text())),
      deadline: !deadline || deadline === '-' ? null : date(deadline),
      url: detail.href,
    });
  }
  return { count: Number(count), notices };
}

export function parsePreparedNotice(html) {
  const $ = load(html);
  const root = $('.bbs_ViewA');
  const detail = Object.fromEntries(
    root
      .find('.bbsV_data li')
      .map((_, li) => {
        const node = $(li).clone(),
          key = clean(node.find('strong').text());
        node.find('strong').remove();
        return [[key, clean(node.text())]];
      })
      .get(),
  );
  const title = clean(root.children('h3').text());
  const table = $('table').filter((_, t) =>
    clean($(t).find('caption').text()).startsWith('주택형 안내'),
  );
  if (
    $('input[name=panId]').first().val() !== S12_NOTICE_ID ||
    !title ||
    detail['유형'] !== '행복주택' ||
    !detail['공고상태'] ||
    table.length !== 1
  )
    throw Error('가구 배치에 연결한 LH 공고와 공급표를 확인해 주세요.');
  const rows = table.find('tbody tr').toArray();
  const types = HOUSING_PLANS.filter(
    (plan) =>
      plan.sourceKind === 'official-drawing' &&
      plan.noticeId === S12_NOTICE_ID &&
      rows.some((r) => {
        const type = clean($(r).children('th').text()).match(/^([0-9]+[A-Z]+)형/);
        return (
          type?.[1] === plan.type && Number(clean($(r).children('td').first().text())) === plan.area
        );
      }),
  ).map((p) => p.type);
  const end = clean($('#sta_acpDt').text()).split('~').at(-1).trim();
  const region = $('li.w100')
    .map((_, el) => clean($(el).text()).match(/^소재지\s*:\s*(\S+)/)?.[1])
    .get()[0];
  if (!region) throw Error('LH 단지의 소재지를 확인해 주세요.');
  return {
    id: S12_NOTICE_ID,
    title,
    region,
    status: detail['공고상태'],
    posted: date(detail['공고일']),
    deadline: end ? date(end) : null,
    url: NOTICE,
    types,
  };
}

async function readPage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw Error('LH 응답 ' + response.status);
  return response.text();
}

export async function collectNotices(read = readPage) {
  const byId = new Map();
  const query = new URL(NOTICE_LIST);
  query.searchParams.set('listCo', '100');
  const first = parseNoticePage(await read(query));
  for (let page = 1; page <= Math.max(1, Math.ceil(first.count / 100)); page++) {
    query.searchParams.set('currPage', String(page));
    const batch = page === 1 ? first : parseNoticePage(await read(query));
    for (const notice of batch.notices) byId.set(notice.id, notice);
  }
  if (byId.size !== first.count) throw Error('목록 건수가 달라졌습니다. 다시 동기화해 주세요.');
  const prepared = parsePreparedNotice(await read(NOTICE));
  byId.set(prepared.id, prepared);
  return {
    checkedAt: new Date().toISOString(),
    notices: [...byId.values()].sort(
      (a, b) => b.posted.localeCompare(a.posted) || b.id.localeCompare(a.id),
    ),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const target = resolve(process.argv[2] || 'public/housing-notices.json');
  const temp = target + '.' + process.pid + '.tmp';
  try {
    const data = await collectNotices();
    await writeFile(temp, JSON.stringify(data, null, 2) + '\n');
    await rename(temp, target);
    console.log('LH 행복주택 공고 ' + data.notices.length + '건 · ' + data.checkedAt);
  } finally {
    await rm(temp, { force: true });
  }
}
