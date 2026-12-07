import { test, expect } from '@playwright/test';

for (const width of [1440, 1024, 900, 390, 320])
  test(`첫 화면 ${width}px에서 공고 도면과 저장한 방을 각각 연다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width < 400 ? 844 : 900 });
    await page.addInitScript(() => localStorage.setItem('room-ggu-model', 'off'));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /행복주택에 들어갈까/ })).toBeInViewport();
    const enter = page.getByRole('link', { name: '내 방 꾸미기', exact: true });
    await expect(enter).toBeInViewport();
    await expect(page.getByRole('link', { name: '공고 도면 보기' })).toBeInViewport();
    await expect(page.getByRole('link', { name: '내 가구로 확인하기' })).toBeInViewport();
    await expect(page.locator('#chat-input')).toHaveCount(0);
    await enter.click();
    await expect(page).toHaveURL(/editor=free/);
    await page.waitForFunction(() => window.__roomggu?.ready());
    await expect(page).toHaveTitle('룸꾸 — 내 방 꾸미기');
    await expect(page.locator('#chat-input')).toBeInViewport();
    await expect(page.getByRole('button', { name: '방 추가', exact: true })).toBeVisible();
    await expect(page.locator('.hn-hero')).toHaveCount(0);
    if (width === 1440 || width === 390)
      await page.screenshot({ path: `/tmp/room-ggu-room-first-${width}.png` });
    await page.locator('#chat-input').fill('거실 가로 5m 세로 4m');
    await page.locator('#chat-input').press('Enter');
    await expect.poll(() => page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(5);
    const state = await page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
    await page.getByRole('button', { name: '파일과 설정', exact: true }).click();
    await page.getByRole('menuitem', { name: '도면으로 시작 · 행복주택', exact: true }).click();
    await expect(page).toHaveURL(/view=housing/);
    await expect(page.getByRole('heading', { name: '행복주택 모집공고', level: 1 })).toBeFocused();
    await expect(page.getByRole('link', { name: '26A 가구 배치 시작' })).toBeInViewport();
    await page.getByRole('link', { name: '룸꾸 홈', exact: true }).click();
    await expect(page.getByRole('heading', { name: /행복주택에 들어갈까/ })).toBeInViewport();
    await enter.click();
    await page.waitForFunction(() => window.__roomggu?.ready());
    await expect(page).toHaveTitle('룸꾸 — 내 방 꾸미기');
    expect(await page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(5);
    expect(
      await page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state))),
    ).toEqual(state);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (width === 1440 || width === 390)
      await page.screenshot({ path: `/tmp/room-ggu-room-home-${width}.png` });
    expect(errors).toEqual([]);
  });

test('GPU가 없는 첫 방문도 입력과 방 꾸미기를 바로 사용할 수 있다', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'gpu', { get: () => undefined, configurable: true }),
  );
  await page.goto('/');
  await page.getByRole('link', { name: '내 방 꾸미기', exact: true }).click();
  await page.waitForFunction(() => window.__roomggu?.ready());
  await expect(page.locator('#chat-input')).toBeVisible();
  await page.locator('#chat-input').fill('거실 가로 4m 세로 3m');
  await page.locator('#chat-input').press('Enter');
  await expect.poll(() => page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(4);
});
