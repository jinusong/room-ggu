import { test, expect } from '@playwright/test';

const read = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
const walker = (page) =>
  page.evaluate(() => {
    const w = window.__roomggu.app.scenes.three?.walkMode;
    if (!w) return null;
    const room = w.world.rooms.find(
      (r) => w.pos.x >= r.x0 && w.pos.x <= r.x1 && w.pos.z >= r.z0 && w.pos.z <= r.z1,
    );
    return { x: w.pos.x, z: w.pos.z, yaw: w.yaw, eye: w.eye, room: room?.name || null };
  });
// 의자·소파를 바라보는 자리에 세운다. 걸어서 찾아가는 길은 단위 테스트가 본다.
const faceSeat = (page, type) =>
  page.evaluate((type) => {
    const w = window.__roomggu.app.scenes.three.walkMode;
    const s = w.world.seats.find((s) => s.type === type);
    const a = (s.item.angle * Math.PI) / 180,
      fx = Math.sin(a),
      fz = Math.cos(a);
    w.pos = { x: s.x + fx * 0.9, z: s.z + fz * 0.9 };
    w.yaw = Math.atan2(fx, fz);
    w.apply();
    return s.name;
  }, type);

// 시작 창에서 26형과 의자·소파를 골라 시작한다.
async function start26(page) {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await dialog.getByRole('radio', { name: /^26형/ }).click();
  for (const name of ['슈퍼싱글 침대', '책상', '의자', '소파']) {
    const b = dialog.getByRole('button', { name: new RegExp(name) }).first();
    if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click();
  }
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  await expect(dialog).toHaveCount(0);
}

test('1440px 1인칭으로 걷고 벽에 막히고 의자·소파에 앉았다 일어선다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start26(page);
  const before = await read(page);
  const history = await page.evaluate(() => window.__roomggu.app.history.length);
  // 평면도에서 바로 시작하면 집 전체 3D로 바뀐다.
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  const status = page.locator('.walk-status');
  await expect(status).toContainText('현관');
  await expect(status).toContainText('서서 보는 중');
  await expect(status).toContainText('눈높이 158cm');
  await expect(page.locator('.stage-bottom')).toBeHidden();
  const start = await walker(page);

  // 앞으로 걸어 다른 공간으로 들어간다.
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await walker(page)).room, { timeout: 15000 }).not.toBe('현관');
  await page.keyboard.up('KeyW');
  const moved = await walker(page);
  expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeGreaterThan(0.8);
  await expect(status).toContainText(moved.room);

  // Shift를 누르고 오른쪽으로 계속 걸어도 벽 밖으로 나가지 않는다.
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('Shift');
  expect((await walker(page)).room).not.toBeNull();

  // 방향키로 돈다.
  const yaw = (await walker(page)).yaw;
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(800);
  await page.keyboard.up('ArrowLeft');
  expect((await walker(page)).yaw).toBeGreaterThan(yaw + 0.2);

  // 의자를 바라보고 E를 누르면 앉은 눈높이로 바뀌고, 걸으려 하면 일어서라고 알린다.
  await faceSeat(page, 'chair');
  await page.keyboard.press('KeyE');
  await expect(status).toContainText('의자에 앉아 보는 중');
  await expect(status).toContainText('서면 158cm');
  const seated = await walker(page);
  expect(seated.eye).toBeLessThan(1.3);
  expect(seated.eye).toBeGreaterThan(1.0);
  await page.screenshot({ path: '/tmp/walk-sitting-1440.png' });
  await page.keyboard.press('KeyW');
  await expect(page.locator('.walk-note')).toContainText('E를 눌러 일어서면');
  expect((await walker(page)).x).toBeCloseTo(seated.x, 5);
  await page.getByRole('button', { name: '일어서기' }).click();
  await expect(status).toContainText('서서 보는 중');

  await faceSeat(page, 'sofa');
  await page.getByRole('button', { name: '앞의 자리에 앉기' }).click();
  await expect(status).toContainText('소파에 앉아 보는 중');
  await page.keyboard.press('KeyE');

  // 앉을 자리가 없는 현관에서 앉으려 하면 알려 준다.
  await page.evaluate(() => {
    const w = window.__roomggu.app.scenes.three.walkMode;
    const r = w.world.rooms.find((r) => r.type === 'entry');
    w.pos = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
    w.apply();
  });
  await page.keyboard.press('KeyE');
  await expect(page.locator('.walk-note')).toContainText('앉을 의자·소파·침대가 없어요');
  await page.screenshot({ path: '/tmp/walk-standing-1440.png' });

  // Esc로 나가면 둘러보기 3D로 돌아가고 시작 버튼에 초점이 돌아온다. 걷기는 배치를 바꾸지 않는다.
  await page.keyboard.press('Escape');
  await expect(status).toHaveCount(0);
  await expect(page.locator('#walk-start')).toBeFocused();
  expect(await page.evaluate(() => !!window.__roomggu.app.scenes.three.walkMode)).toBe(false);
  await expect(page.locator('.stage-bottom')).toBeVisible();
  expect(await read(page)).toEqual(before);
  expect(await page.evaluate(() => window.__roomggu.app.history.length)).toBe(history);
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect(await page.evaluate(() => window.__roomggu.app.view.walk)).toBeNull();
  expect(errors).toEqual([]);
});

test('키보드만으로 1인칭을 켜고 입력창 글자는 걷기로 쓰지 않는다', async ({ page }) => {
  await start26(page);
  // 방 하나 3D에서 켜도 집 전체로 걷는다.
  await page.evaluate(() => {
    window.__roomggu.store.setThree(true);
    window.__roomggu.store.setThreeRoom(true);
  });
  await page.locator('#walk-start').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.walk-status')).toContainText('1인칭');
  expect(await page.evaluate(() => window.__roomggu.app.view.threeRoom)).toBe(false);
  await expect(page.locator('main.stage')).toBeFocused();
  const at = await walker(page);
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyS');
  expect(await walker(page)).not.toEqual(at);

  const still = await walker(page);
  await page.locator('#chat-input').fill('');
  await page.locator('#chat-input').pressSequentially('wasd');
  await expect(page.locator('#chat-input')).toHaveValue('wasd');
  expect(await walker(page)).toEqual(still);

  await page.getByRole('button', { name: '1인칭 나가기' }).click();
  await expect(page.locator('.walk-status')).toHaveCount(0);
  await expect(page.locator('#walk-start')).toBeFocused();
});

test('현관이 집 안과 막혀 있으면 현관에 갇히지 않게 가장 큰 방에서 시작한다', async ({ page }) => {
  await start26(page);
  // 현관과 맞닿은 안쪽 문을 모두 막는다(사진에서 문을 못 찾은 집과 같은 상태).
  await page.evaluate(() => {
    const { app, store } = window.__roomggu,
      list = [app.state, ...app.state.otherRooms],
      entry = list.find((r) => r.room.type === 'entry').roomId;
    for (const r of list) if (r.roomId !== entry) store.setDoor(entry, r.roomId, { closed: true });
  });
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  // 26형에서 가장 큰 방은 거실·침실이다.
  await expect(page.locator('.walk-status')).toContainText('거실·침실');
  expect((await walker(page)).room).toBe('거실·침실');
  await page.keyboard.press('Escape');
  // 막은 벽 하나를 벽 없이 트면 다시 현관에서 시작해 걸어 들어간다.
  await page.evaluate(() => {
    const { app, store } = window.__roomggu,
      entry = [app.state, ...app.state.otherRooms].find((r) => r.room.type === 'entry').roomId,
      shut = app.state.floorplan.doors.find((d) => d.closed && d.rooms.includes(entry));
    store.setDoor(...shut.rooms, { closed: false });
    store.setDoor(...shut.rooms, { open: true });
  });
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await expect(page.locator('.walk-status')).toContainText('현관');
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await walker(page)).room, { timeout: 15000 }).not.toBe('현관');
  await page.keyboard.up('KeyW');
});

test('390px에서는 1인칭 버튼을 두지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await expect(page.locator('#walk-start')).toHaveCount(0);
});
