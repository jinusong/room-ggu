import { test, expect } from '@playwright/test';
import { studioLink } from '../src/app/housing-plans.js';

async function result(page) {
  await page.goto('/?tool=housing');
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.getByRole('button', { name: '기본 결과 보기', exact: true }).click();
  return page.locator('.housing-furniture-notes');
}

async function saveBed(notes, width = '100') {
  await notes.getByRole('spinbutton', { name: '침대 가로 (cm)' }).fill(width);
  await notes.getByRole('spinbutton', { name: '침대 깊이 (cm)' }).fill('200');
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
}

for (const width of [1440, 390]) {
  test(`저장한 치수 자리에서 도면으로 이동하고 기존 배치를 ${width}px에서 지킨다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width < 400 ? 844 : 900 });
    await page.goto('/' + studioLink('26A'));
    if (width <= 740) await page.getByRole('button', { name: '가구 추가', exact: true }).click();
    await page.getByRole('radio', { name: '의자', exact: true }).check();
    await page.getByRole('button', { name: '평면도에 놓기', exact: true }).click();
    const before = await page.evaluate(() => localStorage.getItem('room-ggu-housing-s12-v1-26A'));

    const notes = await result(page);
    await saveBed(notes);
    await expect(notes.locator('.housing-plan-links')).toHaveCount(1);
    await expect(page.locator('.housing-result .housing-plan-links')).toHaveCount(1);
    await notes.getByText('지원 도면에서 가구 배치 체험하기', { exact: true }).click();
    await expect(notes.getByText(/접수 종료된 공고의 지원 도면/)).toBeVisible();
    await expect(notes.getByText(/평면도에 놓기를 눌러야/)).toBeVisible();
    expect(await notes.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await notes.screenshot({ path: `/tmp/room-hunt-layout-notes-${width}.png` });
    await notes.getByRole('link', { name: '26A · 26.89㎡ 가구 놓기' }).click();
    expect(await page.evaluate(() => localStorage.getItem('room-ggu-housing-s12-v1-26A'))).toBe(
      before,
    );
    await expect(page.locator('[data-furniture="chair"]')).toHaveCount(1);
    await expect(page.locator('[data-furniture="bed"]')).toHaveCount(0);
    if (width <= 740) await page.getByRole('button', { name: '가구 추가', exact: true }).click();
    await page.getByRole('button', { name: '침대 100 × 200 cm 불러오기', exact: true }).click();
    await expect(page.getByRole('spinbutton', { name: '가로 (cm)', exact: true })).toHaveValue(
      '100',
    );
    await expect(page.locator('[data-furniture="bed"]')).toHaveCount(0);
    await page.getByRole('button', { name: '평면도에 놓기', exact: true }).click();
    await expect(page.locator('[data-furniture="bed"]')).toHaveCount(1);
  });
}

test('저장된 치수는 재방문에 연결하고 수정 중에는 저장 전 안내로 돌아간다', async ({ page }) => {
  let notes = await result(page);
  await saveBed(notes);
  notes = await result(page);
  await expect(notes.locator('.housing-plan-links')).toHaveCount(1);
  await notes.getByRole('spinbutton', { name: '침대 가로 (cm)' }).fill('110');
  await expect(notes.locator('.housing-plan-links')).toHaveCount(0);
  await expect(notes.getByRole('status')).toContainText('바꾼 치수는 저장한 뒤');
  await expect(page.locator('.housing-result .housing-plan-links')).toHaveCount(1);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('room-ggu-housing-furniture-notes-v1')).notes[0].width,
    ),
  ).toBe(100);
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
  await expect(notes.locator('.housing-plan-links')).toHaveCount(1);
  await notes.getByRole('button', { name: '치수 메모 지우기', exact: true }).click();
  await expect(notes.locator('.housing-plan-links')).toHaveCount(0);
  await expect(page.locator('.housing-result .housing-plan-links')).toHaveCount(1);
});

test('저장 실패한 치수를 도면으로 가져갈 수 있다고 안내하지 않는다', async ({ page }) => {
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'room-ggu-housing-furniture-notes-v1') throw Error('blocked');
      return setItem.call(this, key, value);
    };
  });
  const notes = await result(page);
  await saveBed(notes);
  await expect(notes.getByRole('status')).toContainText('저장하지 못했어요');
  await expect(notes.getByRole('spinbutton', { name: '침대 가로 (cm)' })).toHaveValue('100');
  await expect(notes.locator('.housing-plan-links')).toHaveCount(0);
  await expect(page.locator('.housing-result .housing-plan-links')).toHaveCount(1);
  await page.getByText('지원 도면에서 가구 배치 체험하기', { exact: true }).click();
  await page.getByRole('link', { name: '16A · 16.98㎡ 가구 놓기' }).click();
  await expect(page.locator('.housing-furniture-import')).toHaveCount(0);
});
