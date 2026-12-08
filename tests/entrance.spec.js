import { test, expect } from '@playwright/test';

const read = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
for (const width of [1440, 1024, 900]) {
  test(`${width}px 현관 추가·문 편집·삭제·복원·3D`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 400 ? 844 : 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/?model=off');
    await page.waitForFunction(() => window.__roomggu?.ready());
    await page.locator('#chat-input').fill('현관 하나 추가해줘');
    await page.getByRole('button', { name: '설명 보내기', exact: true }).click();
    await expect.poll(async () => (await read(page)).room.type).toBe('entry');
    const initial = await read(page);
    expect(initial.floorplan.entrances).toHaveLength(1);
    await page.getByRole('button', { name: '도구 열기', exact: true }).click();
    await page.getByRole('menuitem', { name: '현관문 설정', exact: true }).click();
    const tool = page.locator('[data-surface="entry-door"]').last();
    await expect(tool.getByRole('heading', { name: '외부 현관문' })).toBeVisible();
    await tool.getByRole('textbox', { name: '현관문 폭', exact: true }).fill('70');
    await tool.getByRole('textbox', { name: '현관문 폭', exact: true }).press('Enter');
    expect((await read(page)).floorplan.entrances[0].width).toBe(0.7);
    await tool.getByRole('button', { name: '바깥쪽으로 열기', exact: true }).click();
    expect((await read(page)).floorplan.entrances[0].flip).toBe(true);
    const applied = await read(page);
    await page.evaluate(() => window.__roomggu.store.undo({ quiet: true }));
    expect((await read(page)).floorplan.entrances[0].flip).not.toBe(true);
    await page.evaluate(() => window.__roomggu.store.redo({ quiet: true }));
    expect(await read(page)).toEqual(applied);
    await page.evaluate(() => document.fonts.ready);
    await tool.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/entrance-filled-${width}.png` });
    await tool.getByRole('button', { name: '현관문 삭제', exact: true }).click();
    await expect(tool.getByRole('button', { name: '현관문 놓기' })).toBeVisible();
    expect((await read(page)).floorplan.entrances).toBeUndefined();
    await page.screenshot({ path: `/tmp/entrance-empty-${width}.png` });
    await tool.getByRole('button', { name: '현관문 놓기' }).click();
    await expect(tool.getByRole('button', { name: '현관문 삭제' })).toBeVisible();
    await page.evaluate(() => window.__roomggu.store.setThree(true));
    await page.waitForFunction(() => {
      let found = false;
      window.__roomggu.app.scenes.three?.scene?.traverse((o) => {
        if (o.userData.exteriorDoor) found = true;
      });
      return found;
    });
    await page.evaluate(() => window.__roomggu.store.setThreeRoom(true));
    await page.waitForFunction(() => {
      let found = false;
      window.__roomggu.app.scenes.three?.room?.traverse((o) => {
        if (o.userData.exteriorDoor) found = true;
      });
      return found;
    });
    await expect(page.locator('#chat-input')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: `/tmp/entrance-three-${width}.png` });
    const saved = await read(page);
    await page.reload();
    await page.waitForFunction(() => window.__roomggu?.ready());
    expect(await read(page)).toEqual(saved);
    expect(errors).toEqual([]);
  });
}

// 시작 창에서 행복주택 26형(현관 외벽에 현관문)으로 시작한다.
async function start26(page) {
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await dialog.getByRole('radio', { name: /^26형/ }).click();
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  await expect(dialog).toHaveCount(0);
}

test('외벽 현관문을 평면도에서 선택하고 끌어 옮긴다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await start26(page);
  const entry = await page.evaluate(() =>
    window.__roomggu.app.state.otherRooms.find((r) => r.room.type === 'entry'),
  );
  const ids = [entry.roomId, '@outside'];
  await page.waitForFunction((ids) => window.__roomggu.app.scenes.house.doorAnchor(ids), ids);
  await page.waitForTimeout(300);
  const p = await page.evaluate((ids) => window.__roomggu.app.scenes.house.doorAnchor(ids), ids);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByRole('group', { name: /외부 현관문/ })).toBeVisible();
  const before = await read(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  // 26형 현관문은 벽 오른쪽 끝에 붙어 있어 왼쪽으로 끈다.
  await page.mouse.move(p.x - 14, p.y, { steps: 10 });
  await page.mouse.up();
  expect((await read(page)).floorplan.entrances[0].offset).not.toBe(
    before.floorplan.entrances[0].offset,
  );
  await page.evaluate(() => window.__roomggu.store.undo({ quiet: true }));
  expect(await read(page)).toEqual(before);
});

test('현관문 오류는 기존 배치·실행 취소 기록을 보존한다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await start26(page);
  await page.evaluate(() => {
    const { store, app } = window.__roomggu;
    store.switchSpace(app.state.otherRooms.find((r) => r.room.type === 'entry').roomId);
    store.openTool('entry-door');
  });
  const tool = page.locator('[data-surface="entry-door"]').last();
  const before = await read(page);
  const history = await page.evaluate(() => window.__roomggu.app.history.length);
  await tool.getByRole('combobox', { name: '현관문을 놓을 벽' }).selectOption('right');
  await expect(tool.getByRole('alert')).toContainText('다른 공간');
  expect(await read(page)).toEqual(before);
  expect(await page.evaluate(() => window.__roomggu.app.history.length)).toBe(history);
  await page.screenshot({ path: '/tmp/entrance-error-1440.png' });
  await tool.getByRole('textbox', { name: '현관문 폭', exact: true }).fill('150');
  await tool.getByRole('textbox', { name: '현관문 폭', exact: true }).press('Tab');
  await expect(tool.getByRole('alert').last()).toContainText('60~');
  expect(await read(page)).toEqual(before);
  await page.evaluate(() => window.__roomggu.store.openTool('floorplan'));
  const floorplan = page.locator('[data-surface="floorplan"]').last();
  await floorplan.locator('.house-doors summary').click();
  await floorplan.locator('[data-door-row$="@outside"]').scrollIntoViewIfNeeded();
  await expect(floorplan.locator('[data-door-row$="@outside"]')).toContainText('외벽');
  await page.waitForTimeout(200);
  await page.screenshot({ path: '/tmp/entrance-door-list-1440.png' });
});
