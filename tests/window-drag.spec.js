import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const read = (page) =>
  page.evaluate(() => ({
    room: window.__roomggu.app.state.room,
    history: window.__roomggu.app.history.length,
  }));
async function setup(page, size = { width: 1440, height: 900 }) {
  await page.setViewportSize(size);
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    store.addWindow('back');
    store.setWindow(app.state.room.windows[0].id, {
      offset: 1,
      width: 1.2,
      height: 0.9,
      sill: 0.9,
    });
  });
  await expect(page.locator('[data-window-pane]')).toBeVisible();
}
async function center(page) {
  return page.evaluate(() => {
    const { app } = window.__roomggu;
    const f = app.scenes.house.windowFrames()[0];
    return {
      x: f.points.reduce((n, p) => n + p.x, 0) / 4,
      y: f.points.reduce((n, p) => n + p.y, 0) / 4,
    };
  });
}
for (const width of [1440, 390, 320])
  test(`${width}px 창문 직접 이동·크기 조절·실행 취소`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await setup(page, { width, height: width === 1440 ? 900 : 844 });
    const before = await read(page),
      p = await center(page);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 24, p.y - 8, { steps: 8 });
    await page.mouse.up();
    const moved = await read(page);
    expect(moved.room.windows[0]).not.toEqual(before.room.windows[0]);
    expect(moved.history).toBe(before.history + 1);
    await expect(page.locator('[data-window-toolbar]')).toBeVisible();
    const handle = page.locator('[data-window-handle="br"]');
    const h = await handle.boundingBox();
    await page.mouse.move(h.x + 22, h.y + 22);
    await page.mouse.down();
    await page.mouse.move(h.x + 44, h.y + 8, { steps: 8 });
    await page.mouse.up();
    const resized = await read(page);
    expect(resized.room.windows[0].width).not.toBe(moved.room.windows[0].width);
    expect(resized.history).toBe(moved.history + 1);
    await page.evaluate(() => window.__roomggu.store.undo());
    expect((await read(page)).room.windows[0]).toEqual(moved.room.windows[0]);
    await page.evaluate(() => window.__roomggu.store.undo());
    expect((await read(page)).room.windows[0]).toEqual(before.room.windows[0]);
    expect(errors).toEqual([]);
  });
test('창문 이동 취소·키보드 이동·방 선택 전환 취소는 배치와 기록을 보존', async ({ page }) => {
  await setup(page);
  const [home, other] = await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    const home = app.state.roomId;
    store.addSpace('bedroom', { side: 'front' });
    const other = app.state.roomId;
    store.switchSpace(home);
    return [home, other];
  });
  const before = await read(page),
    p = await center(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 25, p.y, { steps: 4 });
  expect((await read(page)).room.windows).not.toEqual(before.room.windows);
  const saved = await page.evaluate(() => {
    const { store } = window.__roomggu;
    store.toggle('grid');
    return JSON.parse(localStorage.getItem(store.KEY)).room.windows;
  });
  expect(saved).toEqual(before.room.windows);
  const ready = page.waitForEvent('download');
  await page.evaluate(() => window.__roomggu.store.exportJSON());
  const download = await ready;
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported.room.windows).toEqual(before.room.windows);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await read(page)).toEqual(before);
  const pane = page.locator('[data-window-pane]');
  await pane.focus();
  await page.keyboard.press('ArrowRight');
  expect((await read(page)).room.windows[0].offset).toBeCloseTo(1.05);
  const at = await center(page),
    moved = await read(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 30, at.y, { steps: 4 });
  await page.evaluate((id) => window.__roomggu.store.switchSpace(id), other);
  await page.mouse.up();
  await page.evaluate((id) => window.__roomggu.store.switchSpace(id), home);
  expect((await read(page)).room.windows[0]).toEqual(moved.room.windows[0]);
  expect((await read(page)).history).toBe(moved.history);
});

test('모바일 터치로 창문을 끌고, 포인터 취소는 원래 배치로 되돌린다', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chrome CDP 터치 입력 검사');
  await setup(page, { width: 390, height: 844 });
  const before = await read(page),
    p = await center(page),
    cdp = await page.context().newCDPSession(page);
  const send = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })),
    });
  await send('touchStart', [[p.x, p.y]]);
  await send('touchMove', [[p.x + 25, p.y]]);
  await send('touchEnd', []);
  expect((await read(page)).room.windows[0].offset).not.toBe(before.room.windows[0].offset);
  const after = await read(page),
    at = await center(page);
  await send('touchStart', [[at.x, at.y]]);
  await send('touchMove', [[at.x - 25, at.y]]);
  await send('touchCancel', []);
  expect(await read(page)).toEqual(after);
  await cdp.detach();
});

test('창문 드래그는 다른 포인터가 먼저 떨어져도 첫 포인터를 따른다', async ({ page }) => {
  await setup(page);
  const before = await read(page);
  const p = await center(page);
  const pane = page.locator('[data-window-pane]');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await pane.dispatchEvent('pointermove', { pointerId: 42, clientX: p.x + 60, clientY: p.y });
  await pane.dispatchEvent('pointerup', { pointerId: 42 });
  expect(await read(page)).toEqual(before);
  await page.mouse.move(p.x + 25, p.y, { steps: 4 });
  await page.mouse.up();
  const after = await read(page);
  expect(after.room.windows[0].offset).not.toBe(before.room.windows[0].offset);
  expect(after.history).toBe(before.history + 1);
});

test('창문 드래그 중 별도 방 편집이 들어와도 서로의 변경을 되돌리지 않는다', async ({ page }) => {
  await setup(page);
  const before = await read(page);
  const p = await center(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 24, p.y, { steps: 5 });
  const moved = await read(page);
  expect(moved.room.windows).not.toEqual(before.room.windows);
  await page.evaluate(() => window.__roomggu.store.setRoomDim('h', 3));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const edited = await read(page);
  expect(edited.room.h).toBe(3);
  expect(edited.room.windows).toEqual(moved.room.windows);
  expect(edited.history).toBe(before.history + 2);
  await page.evaluate(() => window.__roomggu.store.undo());
  expect((await read(page)).room).toEqual(moved.room);
  await page.evaluate(() => window.__roomggu.store.undo());
  expect(await read(page)).toEqual(before);
});

test('네 벽의 창문을 평면도에서 잡아 이동하고 옆벽은 위아래 키로 조절한다', async ({ page }) => {
  await setup(page);
  for (const wall of ['back', 'left', 'right', 'front']) {
    await page.evaluate((wall) => {
      const { app, store } = window.__roomggu;
      store.setWindow(app.state.room.windows[0].id, {
        wall,
        offset: 1,
        width: 1.2,
        height: 0.9,
        sill: 0.9,
      });
    }, wall);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const p = await center(page),
      before = await read(page);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 22, p.y + 10, { steps: 5 });
    await page.mouse.up();
    expect((await read(page)).room.windows[0]).not.toEqual(before.room.windows[0]);
  }
  await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    store.setWindow(app.state.room.windows[0].id, { wall: 'left', offset: 1 });
  });
  await page.locator('[data-window-pane]').focus();
  await page.keyboard.press('ArrowUp');
  expect((await read(page)).room.windows[0].offset).toBeCloseTo(0.95);
});
