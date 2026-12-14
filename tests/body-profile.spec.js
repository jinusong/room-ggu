import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 90_000 });
const read = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
const ready = (page) => page.waitForFunction(() => window.__roomggu?.ready());
async function openBody(page) {
  await page.goto('/?model=off');
  await ready(page);
  await page.evaluate(() => window.__roomggu.store.openTool('avatar'));
  const tool = page.locator('[data-surface=avatar]').last();
  await tool.locator('.avatar-body summary').click();
  return tool;
}

test('체형 쌍 저장·한 번에 되돌리기·복원·키 추정 초기화', async ({ page }) => {
  const tool = await openBody(page);
  await expect(tool.getByLabel('어깨 너비', { exact: true })).toHaveValue('44');
  await expect(tool.locator('.avatar-body summary')).toContainText('키로 추정');
  const before = await read(page);
  const count = await page.evaluate(() => window.__roomggu.app.history.length);
  await tool.getByLabel('어깨 너비', { exact: true }).fill('52.5');
  await tool.getByLabel('몸통 두께', { exact: true }).fill('24');
  await tool.getByRole('button', { name: '체형 저장', exact: true }).click();
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: 52.5, depthCm: 24 });
  expect(await page.evaluate(() => window.__roomggu.app.history.length)).toBe(count + 1);
  await page.locator('#undo').click();
  expect((await read(page)).avatar).toEqual(before.avatar);
  await page.locator('#redo').click();
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: 52.5, depthCm: 24 });
  await page.reload();
  await ready(page);
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: 52.5, depthCm: 24 });
  const restored = page.locator('[data-surface=avatar]').last();
  if (!(await restored.getByLabel('어깨 너비', { exact: true }).isVisible()))
    await restored.locator('.avatar-body summary').click();
  await restored.getByRole('button', { name: '키로 다시 추정', exact: true }).click();
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: null, depthCm: null });
  await expect(restored.locator('.avatar-body summary')).toContainText('44 × 26cm');
  await page.locator('#undo').click();
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: 52.5, depthCm: 24 });
});

test('빈 값·범위 오류에서 입력을 보존하고 올바른 값으로 고친다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  const tool = await openBody(page);
  await expect(tool.getByRole('button', { name: '체형 저장', exact: true })).toBeInViewport();
  const shoulder = tool.getByLabel('어깨 너비', { exact: true });
  const depth = tool.getByLabel('몸통 두께', { exact: true });
  await shoulder.fill('');
  await depth.fill('99');
  await tool.getByRole('button', { name: '체형 저장', exact: true }).click();
  await expect(shoulder).toBeFocused();
  await expect(shoulder).toHaveValue('');
  await expect(depth).toHaveValue('99');
  await expect(tool.locator('.avatar-body')).toContainText('20~80cm');
  await expect(tool.locator('.avatar-body')).toContainText('10~60cm');
  expect((await read(page)).avatar.shoulderCm).toBeNull();
  await shoulder.fill('80');
  await depth.fill('60');
  await tool.getByRole('button', { name: '체형 저장', exact: true }).click();
  await expect(tool.locator('.avatar-body [role=alert]')).toHaveCount(0);
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: 80, depthCm: 60 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('1·3인칭과 G·Q·앉았다 일어나기가 저장한 폭·두께를 공유한다', async ({ page }) => {
  await openBody(page);
  await page.evaluate(() => window.__roomggu.store.updateAvatar({ shoulderCm: 55, depthCm: 23 }));
  await page.locator('#walk-start').click();
  await expect(page.locator('.walk-status')).toBeVisible();
  await page.waitForFunction(() => !!window.__roomggu.app.scenes.three?.walkMode);
  const shape = () =>
    page.evaluate(() => {
      const w = window.__roomggu.app.scenes.three.walkMode;
      return { width: w.body.width, depth: w.body.depth, third: !!w.follow };
    });
  expect(await shape()).toEqual({ width: 55, depth: 23, third: false });
  await page.keyboard.press('KeyV');
  expect(await shape()).toEqual({ width: 55, depth: 23, third: true });
  const result = await page.evaluate(() => {
    const w = window.__roomggu.app.scenes.three.walkMode;
    const didGap = w.tryGap();
    if (didGap) w.toggleSide();
    return {
      didGap,
      width: w.body.width,
      depth: w.body.depth,
      footprint:
        w.follow.figure.body.children.find((c) => c.geometry?.type === 'CircleGeometry').scale.y *
        200,
    };
  });
  expect(result.width).toBe(55);
  expect(result.depth).toBe(23);
  expect(result.footprint).toBeCloseTo(23, 5);
  await page.evaluate(() => {
    const w = window.__roomggu.app.scenes.three.walkMode;
    const s = w.world.seats[0];
    w.pos = { x: s.x, z: s.z + 0.9 };
    w.yaw = 0;
    w.apply();
    w.toggleSit();
    w.toggleSit();
  });
  expect((await shape()).width).toBe(55);
  expect((await shape()).depth).toBe(23);
  await page.keyboard.press('Escape');
  expect((await read(page)).avatar).toMatchObject({ shoulderCm: 55, depthCm: 23 });
});

test('고른 통로의 G 이동·충돌·옆걸음과 체형 변경·통로 삭제를 이어서 처리한다', async ({ page }) => {
  await openBody(page);
  await page.evaluate(() => {
    const { app, store } = window.__roomggu,
      state = app.state;
    const bed = state.items.find((item) => item.type === 'bed');
    const desk = state.items.find((item) => item.type === 'desk');
    state.room.w = state.room.d = 6;
    state.items = [
      { ...bed, dims: [110, 60, 200], angle: 0, x: -0.725, z: 0 },
      { ...desk, dims: [190, 75, 90], angle: 0, x: 1.125, z: 0.55 },
    ];
    store.updateAvatar({ shoulderCm: 55, depthCm: 23 });
  });
  await page.locator('#walk-start').click();
  await page.waitForFunction(() => !!window.__roomggu.app.scenes.three?.walkMode);
  const result = await page.evaluate(() => {
    const { app, store } = window.__roomggu,
      w = app.scenes.three.walkMode;
    const [a, b] = w.world.items;
    const target = { roomId: a.roomId, a: a.id, b: b.id };
    const jumped = w.tryGap(target),
      start = { ...w.pos };
    w.move(2, new Set(['f']));
    const frontDistance = Math.hypot(w.pos.x - start.x, w.pos.z - start.z);
    w.toggleSide();
    const side = w.sideways,
      beforeSide = { ...w.pos };
    w.move(2, new Set(['f']));
    const sideDistance = Math.hypot(w.pos.x - beforeSide.x, w.pos.z - beforeSide.z);
    const repeated = w.tryGap();
    const keptTarget = JSON.stringify(w.gapTarget) === JSON.stringify(target);
    store.updateAvatar({ height: 185, shoulderCm: 60, depthCm: 25 });
    w.refresh();
    const refreshed = { height: w.heightCm, eye: w.eye, width: w.body.width, depth: w.body.depth };
    app.state.items = app.state.items.filter((item) => item.id !== b.id);
    w.refresh();
    return {
      jumped,
      frontDistance,
      side,
      sideDistance,
      repeated,
      keptTarget,
      refreshed,
      cleared: w.gapTarget === null,
    };
  });
  expect(result.jumped).toBe(true);
  expect(result.frontDistance).toBeLessThan(0.5);
  expect(result.side).toBe(true);
  expect(result.sideDistance).toBeGreaterThan(0.8);
  expect(result.repeated).toBe(true);
  expect(result.keptTarget).toBe(true);
  expect(result.refreshed).toMatchObject({ height: 185, width: 60, depth: 25 });
  expect(result.refreshed.eye).toBeCloseTo(1.7205, 6);
  expect(result.cleared).toBe(true);
});
