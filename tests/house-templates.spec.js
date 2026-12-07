import { test, expect } from '@playwright/test';

for (const width of [1440, 1024, 900, 390, 320]) {
  test(`${width}px 집 크기 미리보기·적용·수정·되돌리기`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width < 400 ? 844 : 900 });
    await page.addInitScript(() => localStorage.setItem('room-ggu-model', 'off'));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/?editor=free');
    await page.waitForFunction(() => window.__roomggu?.ready());
    const read = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
    const before = await read();
    await page.getByRole('button', { name: /^집 크기 템플릿/ }).click();
    const tool = page.locator('[data-surface="house-templates"]');
    await expect(tool.getByText(/크기를 고르면/)).toBeVisible();
    for (const area of [16, 21, 26, 29, 36, 44]) {
      await tool.getByRole('button', { name: new RegExp(`^${area}㎡급`) }).click();
      await expect(tool.getByRole('img')).toHaveAttribute('aria-label', new RegExp(`${area}㎡급`));
      expect(await read()).toEqual(before);
    }
    await page.evaluate(() => document.fonts.ready);
    await tool.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/room-template-preview-${width}.png` });
    await tool.getByRole('button', { name: '44㎡급으로 현재 배치 바꾸기' }).click();
    await expect(tool.getByText(/적용했어요/)).toBeVisible();
    expect((await read()).otherRooms).toHaveLength(4);
    expect((await read()).items).toHaveLength(0);
    const applied = await read();
    await page.evaluate(() => window.__roomggu.store.undo({ quiet: true }));
    expect(await read()).toEqual(before);
    await page.evaluate(() => window.__roomggu.store.redo({ quiet: true }));
    expect(await read()).toEqual(applied);
    await page.evaluate(() => window.__roomggu.store.setRoomDim('w', 3));
    expect((await read()).room.w).toBe(3);
    await page.reload();
    await page.waitForFunction(() => window.__roomggu?.ready());
    expect((await read()).room.w).toBe(3);
    await expect(page.locator('#chat-input')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: `/tmp/room-template-applied-${width}.png` });
    expect(errors).toEqual([]);
  });
}

test('알 수 없는 템플릿은 기존 배치와 기록을 보존한다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect(
    await page.evaluate(() => {
      const { app, store } = window.__roomggu;
      const before = JSON.stringify(app.state),
        history = app.history.length;
      const error = store.applyHouseTemplate('invalid');
      return !!error && before === JSON.stringify(app.state) && history === app.history.length;
    }),
  ).toBe(true);
});
