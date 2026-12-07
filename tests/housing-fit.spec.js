import { test, expect } from '@playwright/test';
import { HOUSING_FURNITURE_KEY as memoKey } from '../src/app/housing-furniture-notes.js';

const url = '/?tool=furniture-fit';
const compare = (page) => page.getByRole('button', { name: '두 주택형에 놓아 보기' });
const memo = (page) => page.getByRole('button', { name: '비교한 치수를 메모에 저장' });
const card = (page, type) => page.getByRole('article', { name: type + ' 시험 배치' });

test('패치노트의 비교 예시를 열고 수정한 결과 링크를 다시 열 수 있다', async ({
  page,
  context,
}) => {
  await page.goto('/patch-notes/2026-12-07/index.html');
  const link = new URL(
    await page.getByRole('link', { name: '그림 속 침대와 책상으로 비교하기' }).getAttribute('href'),
  );
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.goto('/' + link.search + link.hash);
  await expect(page.getByRole('heading', { name: '시험 배치 결과' })).toBeFocused();
  await expect(card(page, '26A').locator('[data-trial-item]')).toHaveCount(2);
  await page.getByRole('button', { name: '치수 수정' }).press('Enter');
  await expect(page.locator('[name=bed-width]')).toBeFocused();
  await page.locator('[name=bed-width]').fill('100.5');
  await expect(page.getByRole('button', { name: '결과 링크 복사' })).toHaveCount(0);
  await compare(page).click();
  await page.getByRole('button', { name: '결과 링크 복사' }).click();
  const field = page.getByRole('textbox', { name: '이 주소를 복사하세요' });
  await expect(field).toBeFocused();
  const recipient = await context.newPage();
  await recipient.goto(await field.inputValue());
  await expect(recipient.locator('[name=bed-width]')).toHaveValue('100.5');
  await expect(card(recipient, '26A').locator('[data-trial-item]')).toHaveCount(2);
  expect(await recipient.evaluate((key) => localStorage.getItem(key), memoKey)).toBeNull();
  await page.goto('/' + link.search + link.hash);
  await expect(page.locator('[name=bed-width]')).toHaveValue('150');
  await expect(page.getByRole('heading', { name: '시험 배치 결과' })).toBeFocused();
});

async function pair(page) {
  for (const [key, value] of Object.entries({
    'bed-width': '150',
    'bed-depth': '200',
    'desk-width': '140',
    'desk-depth': '80',
  }))
    await page.locator('[name="' + key + '"]').fill(value);
}

test('공고에서 열고 같은 축척으로 비교한 뒤 각 가구의 단독 자리도 바꿔 본다', async ({ page }) => {
  await page.goto('/?view=housing');
  await page.getByRole('button', { name: '도면 있는 공고' }).click();
  await page.locator('summary').filter({ hasText: '주택형 비교' }).click();
  await page.getByRole('link', { name: '내 가구로 두 주택형 비교' }).click();
  await pair(page);
  await compare(page).click();
  await expect(page.getByRole('heading', { name: '시험 배치 결과' })).toBeFocused();
  await expect(page.locator('.fit-verdict')).toHaveText(
    '두 가구를 함께 놓은 예시를 26A에서 찾았어요.',
  );
  const a = card(page, '16A'),
    b = card(page, '26A');
  await expect(a.locator('[data-trial-item]')).toHaveCount(1);
  const toggle = a.getByRole('button', { name: '책상만 보기' });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(a.locator('figcaption')).toContainText('책상');
  await expect(a.locator('[data-trial-item="desk"]')).toHaveCount(1);
  await expect(b.locator('[data-trial-item]')).toHaveCount(2);
  expect(await a.locator('svg').getAttribute('viewBox')).toBe(
    await b.locator('svg').getAttribute('viewBox'),
  );
  const popup = page.waitForEvent('popup');
  await b.getByRole('link', { name: /26A 도면 편집/ }).click();
  await expect((await popup).getByRole('heading', { name: '26A 평면도' })).toBeVisible();
});

test('빈 폼과 잘못된 축에서 초점을 두고, 치수가 바뀌면 이전 결과를 걷는다', async ({ page }) => {
  await page.goto(url);
  await compare(page).click();
  await expect(page.locator('[name=bed-width]')).toBeFocused();
  await page.locator('[name=desk-width]').fill('140');
  await compare(page).click();
  await expect(page.locator('[name=desk-depth]')).toBeFocused();
  await expect(page.locator('[name=desk-depth]')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('[name=desk-depth]').fill('80.5');
  await compare(page).click();
  await expect(card(page, '16A')).toContainText('자리 찾음');
  await page.locator('[name=desk-width]').fill('1500');
  await expect(page.locator('[data-trial-item]')).toHaveCount(0);
  await expect(memo(page)).toHaveCount(0);
  await expect(page.locator('.fit-verdict')).toContainText('다시 놓아 보면');
  await compare(page).click();
  await expect(page.locator('.fit-verdict')).toContainText('찾지 못했어요');
});

test('메모를 불러와 비교할 때 기록을 보존하고 명시적으로 저장한 치수만 편집기에 전달한다', async ({
  page,
}) => {
  await page.goto(url);
  const layoutKey = 'room-ggu-housing-s12-v1-26A';
  await page.evaluate(
    ([key, layout]) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          notes: [
            { type: 'desk', width: 120, depth: 60 },
            { type: 'bed', width: 100, depth: 200 },
          ],
        }),
      );
      localStorage.setItem(layout, '[]');
    },
    [memoKey, layoutKey],
  );
  await page.reload();
  await expect(page.locator('[name=bed-width]')).toHaveValue('100');
  const start = await page.evaluate(() => Object.entries(localStorage));
  await page.locator('[name=bed-width]').fill('150');
  await page.locator('[name=desk-width]').fill('');
  await page.locator('[name=desk-depth]').fill('');
  await compare(page).click();
  expect(await page.evaluate(() => Object.entries(localStorage))).toEqual(start);
  await memo(page).click();
  await expect(page.locator('.fit-save')).toContainText('치수 메모에 저장했어요.');
  const notes = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).notes, memoKey);
  expect(notes).toEqual([
    { type: 'bed', width: 150, depth: 200 },
    { type: 'desk', width: 120, depth: 60 },
  ]);
  expect(await page.evaluate((key) => localStorage.getItem(key), layoutKey)).toBe('[]');
  const popup = page.waitForEvent('popup');
  await card(page, '26A').getByRole('link').click();
  const studio = await popup;
  await expect(studio.getByRole('button', { name: '침대 150 × 200 cm 불러오기' })).toBeVisible();
  // 카드의 링크는 비교에서 찾은 자리를 담아 빈 26A에 그대로 연다(12-07 이어 쓰기). 메모 불러오기는 그대로 남는다.
  await expect(studio.locator('[data-furniture=bed]')).toHaveCount(1);
});

test('모바일에서 저장소를 차단해도 비교하고 저장 실패를 확인할 수 있다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('storage blocked');
      },
    });
  });
  await page.goto('/?view=housing');
  await page.getByRole('button', { name: '다른 도구' }).click();
  await page.getByRole('link', { name: /내 가구로 주택형 비교/ }).click();
  await expect(page.getByText(/직접 입력해서 비교하세요/)).toBeVisible();
  await pair(page);
  await compare(page).click();
  await expect(card(page, '26A').locator('[data-trial-item]')).toHaveCount(2);
  await memo(page).click();
  await expect(page.locator('.fit-save')).toContainText('저장하지 못했어요.');
  expect(await page.locator('.fit-page').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
    true,
  );
});
