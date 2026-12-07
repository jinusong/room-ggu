import { test, expect } from '@playwright/test';
import { S12_NOTICE_ID } from '../src/app/housing-plans.js';

test('공고 도면 바로가기에서 연결된 도면이 없으면 전체 공고를 다시 볼 수 있다', async ({
  page,
}) => {
  const notice = {
    id: '123456',
    title: '시험 공고',
    region: '서울',
    status: '공고중',
    posted: '2026-12-01',
    deadline: null,
    url: 'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=123456',
  };
  await page.route('**/housing-notices.json', (route) =>
    route.fulfill({ json: { checkedAt: new Date().toISOString(), notices: [notice] } }),
  );
  await page.goto('/?view=housing&scope=plans');
  await expect(page.getByText('도면 있는 공고가 없어요.')).toBeVisible();
  await page
    .getByRole('navigation', { name: '이동' })
    .getByRole('link', { name: '공고 찾기' })
    .click();
  await page.getByRole('button', { name: '전체 공고 보기' }).click();
  await expect(page.getByRole('button', { name: '전체 공고', exact: true })).toBeFocused();
  await expect(page).not.toHaveURL(/scope=/);
  await page.goBack();
  await expect(page.getByRole('button', { name: '도면 있는 공고' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goForward();
  await page.reload();
  await expect(page.getByRole('link', { name: /시험 공고/ })).toBeVisible();
});

test('공고 검색과 도면 필터를 함께 쓰고 빈 결과에서 검색으로 돌아간다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?view=housing');
  await page
    .getByRole('navigation', { name: '이동' })
    .getByRole('link', { name: '공고 찾기' })
    .click();
  const search = page.getByRole('searchbox');
  await expect(search).toBeFocused();
  const drawings = page.getByRole('button', { name: '도면 있는 공고' });
  await drawings.click();
  await expect(drawings).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: '16A 가구 배치 시작' })).toBeVisible();
  await expect(page.locator('.hn-list-link')).toHaveCount(0);
  await search.fill('도면없는검색결과');
  await page.getByRole('button', { name: '검색어 지우기' }).click();
  await expect(search).toBeFocused();
  await expect(drawings).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '전체 공고', exact: true }).click();
  await expect(page.locator('.hn-list-link').first()).toBeVisible();
  await page
    .getByRole('navigation', { name: '이동' })
    .getByRole('link', { name: '자가진단' })
    .click();
  await expect(page.getByRole('heading', { name: '행복주택 간편 자가진단' })).toBeVisible();
});

test('공고 검색 결과는 준비된 도면과 LH 원본을 구분한다', async ({ page }) => {
  await page.goto('/?view=housing');
  await expect(page.getByRole('heading', { name: '행복주택 모집공고' })).toBeVisible();
  const search = page.getByRole('searchbox');
  await search.fill('검색결과없음-12345');
  await expect(page.getByText('검색 결과가 없어요.')).toBeVisible();
  await page.getByRole('button', { name: '검색어 지우기' }).click();
  await search.fill('과천');
  await page.getByRole('link', { name: '26A 가구 배치 시작' }).click();
  await expect(page).toHaveURL(new RegExp('notice=' + S12_NOTICE_ID + '&type=26A'));
  await expect(page.getByRole('heading', { name: '26A 평면도' })).toBeVisible();
  await page.getByRole('radio', { name: /16A/ }).check();
  await page.reload();
  await expect(page.getByRole('heading', { name: '16A 평면도' })).toBeVisible();
  await page.getByRole('link', { name: '공고 목록', exact: true }).click();
  await expect(page.getByRole('heading', { name: '행복주택 모집공고' })).toBeVisible();
});
test('다른 공고의 동일 주택형은 과천 도면을 열지 않는다', async ({ page }) => {
  await page.goto('/?notice=999&type=16A');
  await expect(page.getByText(/이 주소의 배치 도면/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '16A 평면도' })).toHaveCount(0);
  const id = '123456';
  const other = {
    id,
    title: '서울 행복주택 모집',
    status: '공고중',
    region: '서울특별시',
    posted: '2026-11-30',
    deadline: null,
    url: 'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=' + id,
    types: ['16A'],
  };
  await page.route('**/housing-notices.json', (route) =>
    route.fulfill({ json: { checkedAt: new Date().toISOString(), notices: [other] } }),
  );
  await page.reload();
  await expect(page.getByRole('link', { name: /서울 행복주택 모집/ })).toHaveAttribute(
    'href',
    other.url,
  );
  await expect(page.getByRole('link', { name: /가구 배치 시작/ })).toHaveCount(0);
});
test('공고 파일을 불러오지 못하면 LH 원문과 재시도를 제공한다', async ({ page }) => {
  const match = '**/housing-notices.json';
  await page.route(match, (route) => route.fulfill({ status: 503, body: 'unavailable' }));
  await page.goto('/?view=housing');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('link', { name: /LH 공식 목록/ })).toBeVisible();
  await page.unroute(match);
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('link', { name: '16A 가구 배치 시작' })).toBeVisible();
});

test('공급표와 대조해 빠진 주택형은 직접 주소와 배치 화면에서도 열리지 않는다', async ({
  page,
}) => {
  await page.route('**/housing-notices.json', (route) =>
    route.fulfill({
      json: {
        checkedAt: new Date().toISOString(),
        notices: [
          {
            id: S12_NOTICE_ID,
            title: '과천 공고',
            region: '경기도',
            status: '접수마감',
            posted: '2026-10-28',
            deadline: null,
            url:
              'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=' +
              S12_NOTICE_ID,
            types: ['16A'],
          },
        ],
      },
    }),
  );
  await page.goto('/?notice=' + S12_NOTICE_ID + '&type=26A');
  await expect(page.getByText(/이 주소의 배치 도면/)).toBeVisible();
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  await expect(page.getByRole('heading', { name: '16A 평면도' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /26A/ })).toHaveCount(0);
});
