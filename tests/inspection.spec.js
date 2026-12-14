import { test, expect } from '@playwright/test';
import { buildStartPlan } from '../src/app/ops.js';
import { LH_PLANS, pickById } from '../src/app/start-plans.js';
import { freshState } from '../src/data.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const current = (page) => page.evaluate(() => window.__roomggu.app.state);
const home = (width = 190) =>
  buildStartPlan(
    LH_PLANS.find((p) => p.size === 16),
    { furniture: [pickById('bed-super'), { ...pickById('desk'), dims: [width, 74, 90] }] },
  ).state;
async function boot(page, layout = home()) {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await load(page, layout);
}
async function load(page, layout) {
  await page.locator('#layout-file').setInputFiles({
    name: '배치.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(layout)),
  });
  await expect.poll(async () => (await current(page)).roomId).toBe(layout.roomId);
}
async function compare(page) {
  await button(page, '배치 점검').click();
  await button(page, 'A/B 비교').click();
}
test('35cm 틈과 개인 체형을 맞대어 보고 선택한 틈 앞에서 3인칭으로 시작한다', async ({ page }) => {
  await boot(page);
  const before = await current(page);
  await button(page, '배치 점검').click();
  const result = page.locator('.gap-result');
  await expect(result).toContainText('옆걸음만');
  await expect(result).toContainText('9cm 부족');
  await expect(result).toContainText('9cm 여유');
  await page.keyboard.press('Control+z');
  expect(await current(page)).toEqual(before);
  await button(page, '이 틈에서 걸어 보기').click();
  await expect(page.locator('.walk-status')).toContainText('3인칭', { timeout: 15000 });
  await expect(page.locator('.walk-gap')).toContainText('35cm · 옆걸음만');
  await expect(page.locator('#walk-record')).toHaveCount(0);
  await button(page, '3인칭 나가기').click();
  expect(await current(page)).toEqual(before);
  await button(page, '배치 점검').click();
  await button(page, '내 체형 설정').click();
  const body = page.locator('.avatar-body').last();
  await expect(body.getByLabel('어깨 너비', { exact: true })).toBeFocused();
  await body.getByLabel('몸통 두께', { exact: true }).fill('36');
  await button(page, '체형 저장').last().click();
  await button(page, '배치 점검').click();
  await expect(result).toContainText('통과 어려움');
  await expect(result).toContainText('1cm 부족');
});

test('A는 새로고침을 견디고 B와 같은 가구를 비교한다. 불러오기 한 번은 실행 취소 한 번이다', async ({
  page,
}) => {
  await boot(page);
  const a = await current(page);
  await compare(page);
  await button(page, '현재 배치를 A로 저장').click();
  await button(page, 'B 편집하기').click();
  const b = home(160);
  b.avatar.shoulderCm = 51;
  b.avatar.depthCm = 29;
  await load(page, b);
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  await compare(page);
  const diff = page.locator('.compare-change');
  await expect(diff).toContainText('+30cm');
  await expect(diff).toContainText('+0.27㎡');
  await expect(diff).toContainText('정면 51cm 기준 16cm 부족 → 14cm 여유');
  await expect(page.locator('.compared').first()).toContainText('35cm · 옆걸음만');
  await expect(page.locator('.compared').last()).toContainText('65cm · 정면 통과');
  await button(page, 'A 다시 저장').click();
  await button(page, '취소').click();
  await expect(diff).toContainText('+30cm');
  await button(page, 'A 불러오기').click();
  await button(page, 'A 적용').click();
  expect((await current(page)).items).toEqual(a.items);
  expect((await current(page)).avatar.shoulderCm).toEqual(51);
  await page.locator('#undo').click();
  expect((await current(page)).items).toEqual(b.items);
  await compare(page);
  await button(page, 'A 삭제').click();
  await button(page, '저장본 삭제').click();
  await expect(button(page, '현재 배치를 A로 저장')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, '배치 점검')).toBeFocused();
});

test('비어 있는 방과 저장이 막힌 환경에서도 A는 현재 탭에서 쓸 수 있다', async ({ page }) => {
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === 'room-ggu-layout-a-v1') throw new Error('quota');
      return save.call(this, k, v);
    };
  });
  await boot(page, freshState());
  await button(page, '배치 점검').click();
  await expect(page.locator('.passage-detail')).toContainText('잴 수 있는 간격이 없어요');
  await button(page, 'A/B 비교').click();
  await button(page, '현재 배치를 A로 저장').click();
  await expect(page.locator('.inspection')).toContainText('이 탭에서만');
  await page.keyboard.press('Escape');
  await compare(page);
  await expect(button(page, 'A 불러오기')).toBeVisible();
  await expect(page.locator('.compare-change')).toContainText('공통으로 잴 가구 쌍이 없어요');
  await expect(page.locator('.compare-change')).not.toContainText('정면');
});
