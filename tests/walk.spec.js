import { test, expect } from '@playwright/test';

// GitHub의 테스트 브라우저는 3D를 소프트웨어로 그려 걷기 테스트 하나가 10~27초 걸린다(내 컴퓨터는 1~5초).
// 기본 30초 한도에 붙어 있어 이 파일만 90초로 둔다.
test.describe.configure({ timeout: 90_000 });

const toolsButton = (page) =>
  page.locator('.walk-hud').getByRole('button', { name: '도구', exact: true });
const openTools = async (page) => {
  await toolsButton(page).click();
  await expect(page.getByRole('dialog', { name: '걷기 도구' })).toBeVisible();
};
const closeTools = async (page) => {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '걷기 도구' })).toHaveCount(0);
  await expect(toolsButton(page)).toBeFocused();
};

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
  await expect(page.locator('.walk-note')).toContainText('E로 일어나면');
  expect((await walker(page)).x).toBeCloseTo(seated.x, 5);
  await expect(page.locator('.walk-hints')).toContainText('E 일어서기');
  await page.keyboard.press('KeyE');
  await expect(status).toContainText('서서 보는 중');

  await faceSeat(page, 'sofa');
  await expect(page.locator('.walk-hints')).toContainText('E 앉기');
  await page.keyboard.press('KeyE');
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

  // Esc로 나가면 시작 버튼에 초점이 돌아온다. 걷기는 배치를 바꾸지 않는다.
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
  await toolsButton(page).press('Enter');
  await page.getByRole('button', { name: '상담', exact: true }).press('Enter');
  await page.locator('#chat-input').fill('');
  await page.locator('#chat-input').pressSequentially('wasd');
  await expect(page.locator('#chat-input')).toHaveValue('wasd');
  expect(await walker(page)).toEqual(still);

  await page.getByRole('button', { name: '걷기로 돌아가기', exact: true }).press('Enter');
  await page.getByRole('button', { name: '1인칭 나가기' }).click();
  await expect(page.locator('.walk-status')).toHaveCount(0);
  await expect(page.locator('#walk-start')).toBeFocused();
  expect(await page.evaluate(() => window.__roomggu.app.view.threeRoom)).toBe(true);
  await expect(page.locator('#viewport-3d')).toBeVisible();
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

// ---------- 1인칭 편집 ----------
const items = (page) =>
  page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return [s, ...s.otherRooms].flatMap((r) =>
      r.items.map((i) => ({
        id: i.id,
        name: i.name,
        room: r.name,
        x: i.x,
        z: i.z,
        angle: i.angle,
      })),
    );
  });
// 이름이 같은 가구를 가운데에 두고 바라본다.
const aimItem = (page, name, dist = 1.4) =>
  page.evaluate(
    ({ name, dist }) => {
      const w = window.__roomggu.app.scenes.three.walkMode;
      const it = w.world.items.find((i) => i.name === name);
      const room = w.world.rooms.find((r) => r.roomId === it.roomId);
      const cx = (it.x0 + it.x1) / 2,
        cz = (it.z0 + it.z1) / 2;
      let vx = (room.x0 + room.x1) / 2 - cx,
        vz = (room.z0 + room.z1) / 2 - cz;
      const L = Math.hypot(vx, vz) || 1;
      w.pos = { x: cx + (vx / L) * dist, z: cz + (vz / L) * dist };
      w.yaw = Math.atan2(-(cx - w.pos.x), -(cz - w.pos.z));
      w.pitch = Math.atan2(it.h / 2 - w.eye, Math.hypot(cx - w.pos.x, cz - w.pos.z));
      w.apply();
      return w.aim?.name || null;
    },
    { name, dist },
  );
// 들고 있는 가구가 들어가는 바닥을 공간 안에서 찾아 그 바닥을 본다.
const aimFit = (page, roomName) =>
  page.evaluate((roomName) => {
    const { store, app } = window.__roomggu;
    const w = app.scenes.three.walkMode,
      h = w.hold,
      r = w.world.rooms.find((x) => x.name === roomName);
    const fits = [];
    for (let x = r.x0 + 0.3; x < r.x1 - 0.3; x += 0.1)
      for (let z = r.z0 + 0.3; z < r.z1 - 0.3; z += 0.1) {
        const lx = Math.round((x - r.cx) * 20) / 20,
          lz = Math.round((z - r.cz) * 20) / 20;
        const c = store.walkCheck({
          id: h.id,
          from: h.from,
          pick: h.pick,
          to: r.roomId,
          x: lx,
          z: lz,
          angle: h.angle,
        });
        if (c.status === 'fits' && c.x === lx && c.z === lz)
          fits.push({ x: r.cx + lx, z: r.cz + lz });
      }
    const t = fits[Math.floor(fits.length / 2)];
    if (!t) return null;
    // 놓을 자리 1m 뒤(+z)에 서서 내려다본다. 그 자리가 막혔으면 옆에서 본다.
    for (const [ox, oz] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const pos = { x: t.x + ox, z: t.z + oz };
      if (!w.world.rooms.some((q) => pos.x > q.x0 && pos.x < q.x1 && pos.z > q.z0 && pos.z < q.z1))
        continue;
      w.pos = pos;
      w.yaw = Math.atan2(-(t.x - pos.x), -(t.z - pos.z));
      w.pitch = -Math.atan2(w.eye, 1);
      w.lastKey = null;
      w.apply();
      if (h.check?.status === 'fits') return h.target;
    }
    return null;
  }, roomName);

test('1440px 1인칭에서 가구를 집어 다른 방으로 옮기고 새 가구를 놓고 빼고 되돌린다', async ({
  page,
}) => {
  await start26(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await expect.poll(() => walker(page), { timeout: 15_000 }).not.toBeNull();
  const hud = page.locator('.walk-hud');
  // 기본 가구 1~6과 가구 찾기(B)·꾸미기(T) 단추. 7~9는 가구 찾기로 고르기 전에는 비어 있다.
  await openTools(page);
  await expect(hud.getByRole('group', { name: '새 가구 들기' }).getByRole('button')).toHaveCount(8);
  await closeTools(page);
  const before = await items(page);
  const chair = before.find((i) => i.name === '의자');
  // 바라본 가구의 이름과 치수가 시야 하단에 뜬다.
  expect(await aimItem(page, '의자')).toBe('의자');
  await expect(hud.locator('.walk-aim')).toContainText('의자');
  await expect(hud.locator('.walk-aim')).toContainText('클릭 집기');
  await page.keyboard.press('f');
  await expect(hud.locator('.walk-aim')).toContainText('놓기');
  // 들고 있으면 Esc는 1인칭을 끝내지 않고 원래대로 둔다.
  await page.keyboard.press('Escape');
  await expect(hud.locator('.walk-note')).toContainText('원래대로');
  await expect(page.locator('.walk-status')).toBeVisible();
  expect(await items(page)).toEqual(before);
  // 다시 집어 주방 빈자리로 옮긴다.
  await aimItem(page, '의자');
  await page.keyboard.press('f');
  expect(await aimFit(page, '주방')).not.toBeNull();
  await expect(hud.locator('.walk-aim')).toContainText('주방에 놓을 수 있어요');
  await page.keyboard.press('f');
  await expect(hud.locator('.walk-note')).toContainText('의자를 주방으로 옮겼어요');
  let now = await items(page);
  expect(now.find((i) => i.id === chair.id).room).toBe('주방');
  expect(now).toHaveLength(before.length);
  // 실행 취소 한 번이면 원래 방, 원래 자리로 돌아간다.
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect.poll(() => items(page)).toEqual(before);
  await expect(hud.locator('.walk-note')).toContainText('되돌렸어요');
  await expect(hud.locator('.walk-note')).not.toContainText('주방으로 옮겼어요');
  await expect(page.locator('#toast')).not.toContainText('되돌렸어요');
  // 도구 창 2번(책상)을 들고 거실·침실 빈자리에 놓는다.
  await page.keyboard.press('2');
  await openTools(page);
  await expect(hud.getByRole('button', { name: /책상/ })).toHaveAttribute('aria-pressed', 'true');
  await closeTools(page);
  expect(await aimFit(page, '거실·침실')).not.toBeNull();
  await page.keyboard.press('f');
  await expect(hud.locator('.walk-note')).toContainText('책상을 놓았어요');
  now = await items(page);
  expect(now.filter((i) => i.name === '책상')).toHaveLength(2);
  // 바라본 가구를 Delete로 빼고 되살린다.
  await aimItem(page, '2인 소파');
  await page.keyboard.press('Delete');
  await expect(hud.locator('.walk-note')).toContainText('2인 소파를 뺐어요');
  expect((await items(page)).some((i) => i.name === '2인 소파')).toBe(false);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect.poll(async () => (await items(page)).some((i) => i.name === '2인 소파')).toBe(true);
  // 1인칭을 나가도, 새로고침해도 배치가 남는다.
  const saved = await items(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.walk-status')).toHaveCount(0);
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect(await items(page)).toEqual(saved);
  expect(errors).toEqual([]);
});

test('1인칭에서 못 놓는 자리는 이유를 보이고 놓지 않으며 마우스로 둘러보고 눌러 집는다', async ({
  page,
}) => {
  await start26(page);
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await expect.poll(() => walker(page), { timeout: 15_000 }).not.toBeNull();
  const hud = page.locator('.walk-hud');
  const canvas = page.locator('.stage canvas').last();
  await expect(page.locator('.walk-status')).toBeVisible();
  // 마우스를 끌면 키를 누르지 않아도 시점이 돈다.
  const yaw0 = (await walker(page)).yaw;
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await walker(page)).yaw).not.toBeCloseTo(yaw0, 2);
  const camYaw = await page.evaluate(() => window.__roomggu.app.scenes.three.camera.rotation.y);
  expect(camYaw).toBeCloseTo((await walker(page)).yaw, 3);
  const before = await items(page);
  // 짧게 누르면 조준점의 가구를 집는다(포인터 잠금이 안 되는 환경).
  await page.evaluate(() => {
    document.exitPointerLock?.();
    window.__roomggu.app.scenes.three.walkMode.noLock = true;
  });
  await expect.poll(() => page.evaluate(() => !document.pointerLockElement)).toBe(true);
  await aimItem(page, '슈퍼싱글 침대', 1.6);
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(hud.locator('.walk-aim')).toContainText('놓기');
  // 소파 위로 가져가면 붉게 이유를 보이고 눌러도 놓지 않는다.
  const blocked = await page.evaluate(() => {
    const w = window.__roomggu.app.scenes.three.walkMode;
    const sofa = w.world.items.find((i) => i.name === '2인 소파');
    const cx = (sofa.x0 + sofa.x1) / 2,
      cz = (sofa.z0 + sofa.z1) / 2;
    w.pos = { x: cx, z: cz + 1.2 };
    w.yaw = 0;
    w.pitch = -Math.atan2(w.eye, 1.2);
    w.lastKey = null;
    w.apply();
    return w.hold.check;
  });
  expect(blocked.status).not.toBe('fits');
  await expect(hud.locator('.walk-aim.is-bad')).toBeVisible();
  await page.keyboard.press('f');
  await expect(hud.locator('.walk-note')).toContainText('놓을 수 없어요');
  expect(await items(page)).toEqual(before);
  // 앉은 채로는 옮기지 않는다.
  await page.keyboard.press('Escape');
  await faceSeat(page, 'chair');
  await page.keyboard.press('e');
  await expect(page.locator('.walk-status')).toContainText('앉아 보는 중');
  await page.keyboard.press('f');
  await expect(hud.locator('.walk-note')).toContainText('일어선 뒤');
  expect(await items(page)).toEqual(before);
});

test('1인칭 가구 찾기는 잠긴 마우스를 풀고 크기를 고르면 다시 잠근다', async ({ page }) => {
  await start26(page);
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await expect.poll(() => walker(page), { timeout: 15_000 }).not.toBeNull();
  const hud = page.locator('.walk-hud');
  // 마우스 잠금은 브라우저마다 다르게 동작한다(맥 헤드리스는 거절하고 GitHub의 리눅스는 잠근 뒤 풀지 않았다).
  // 잠금을 흉내 내 걷기 화면의 규칙만 본다.
  await page.evaluate(() => {
    document.exitPointerLock?.();
    const w = window.__roomggu.app.scenes.three.walkMode;
    let locked = null;
    const fire = () => document.dispatchEvent(new Event('pointerlockchange'));
    Object.defineProperty(document, 'pointerLockElement', {
      configurable: true,
      get: () => locked,
    });
    document.exitPointerLock = () => {
      locked = null;
      fire();
    };
    w.el.requestPointerLock = () => {
      locked = w.el;
      fire();
      return Promise.resolve();
    };
    w.noLock = false;
    w.el.requestPointerLock();
  });
  const isLocked = () => page.evaluate(() => !!document.pointerLockElement);
  await expect.poll(isLocked).toBe(true);
  // 잠긴 채로 가구 찾기를 열면 잠금을 풀고, 크기를 누르면 다시 잠근다.
  await page.keyboard.press('b');
  const finder = page.getByRole('dialog', { name: '가구 찾기' });
  await expect(finder).toBeVisible();
  await expect.poll(isLocked).toBe(false);
  await finder.getByRole('textbox', { name: '가구 검색' }).fill('화분');
  await finder.getByRole('button', { name: /화분 작은 화분/ }).click();
  await expect.poll(isLocked).toBe(true);
  await expect(hud.locator('.walk-aim.is-hold')).toContainText('화분');
  // 잠금이 풀리면(브라우저에서 Esc) 들고 있던 가구를 원래대로 두고 그 안내를 남긴다.
  await page.evaluate(() => document.exitPointerLock());
  await expect(hud.locator('.walk-note')).toContainText('원래대로');
  await expect(hud.locator('.walk-aim.is-hold')).toHaveCount(0);
  // 잠그지 않고 끌어 둘러본 사람은 크기를 골라도 잠그지 않는다.
  await page.keyboard.press('b');
  await expect(finder).toBeVisible();
  await finder.getByRole('textbox', { name: '가구 검색' }).fill('화분');
  await finder.getByRole('button', { name: /화분 작은 화분/ }).click();
  await expect(hud.locator('.walk-aim.is-hold')).toContainText('화분');
  expect(await isLocked()).toBe(false);
  await page.keyboard.press('Escape');
  await expect(hud.locator('.walk-aim.is-hold')).toHaveCount(0);
});

test('1440px 1인칭 가구 찾기로 카탈로그 가구를 골라 놓고 7번 칸·하나 더 들기로 다시 든다', async ({
  page,
}) => {
  await start26(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await expect.poll(() => walker(page), { timeout: 15_000 }).not.toBeNull();
  const hud = page.locator('.walk-hud');
  const bar = hud.getByRole('group', { name: '새 가구 들기' });
  // 7번 칸은 비어 있으면 가구 찾기를 알려 준다.
  await page.keyboard.press('7');
  await expect(hud.locator('.walk-note')).toContainText('7번 칸은 비어 있어요');
  // B로 가구 찾기를 열면 검색칸에 바로 쓴다. 걷기 조작은 멈춘다.
  await page.keyboard.press('b');
  const finder = page.getByRole('dialog', { name: '가구 찾기' });
  await expect(finder).toBeVisible();
  await expect(finder.getByRole('textbox', { name: '가구 검색' })).toBeFocused();
  await expect(finder.getByRole('status')).toContainText('전체 93종');
  const at = await walker(page);
  await page.keyboard.type('wasd');
  await page.waitForTimeout(300);
  expect(await walker(page)).toEqual(at);
  // 없는 말이면 비어 있다고 알리고 초기화로 돌아간다.
  await expect(finder).toContainText('에 맞는 가구가 없어요');
  await finder.getByRole('button', { name: '검색과 분류 초기화' }).click();
  await finder.getByRole('textbox', { name: '가구 검색' }).fill('고양이');
  // 이름에 맞는 고양이 화장실이 먼저, 같은 분류(반려동물)의 가구가 뒤에 온다.
  await expect(finder.locator('li').first()).toHaveAttribute('data-type', 'litter_box');
  await expect(finder.locator('li[data-type="cat_tower"]')).toBeVisible();
  // 크기를 누르면 그 규격을 들고 걷기로 돌아간다.
  await finder.getByRole('button', { name: /캣타워 높은 캣타워 .*들기/ }).click();
  await expect(finder).toHaveCount(0);
  await expect(hud.locator('.walk-aim')).toContainText('캣타워');
  await expect(hud.locator('.walk-aim')).toContainText('높은 캣타워');
  const recent = bar.getByRole('button', { name: /캣타워 높은 캣타워/ });
  await openTools(page);
  await expect(recent).toHaveAttribute('aria-pressed', 'true');
  await expect(recent.locator('kbd')).toHaveText('7');
  await closeTools(page);
  expect(await aimFit(page, '거실·침실')).not.toBeNull();
  await page.keyboard.press('f');
  await expect(hud.locator('.walk-note')).toContainText('캣타워를 놓았어요');
  const tower = await page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return [s, ...s.otherRooms].flatMap((r) => r.items).find((i) => i.name === '캣타워');
  });
  expect(tower.sources).toEqual(Array(3).fill('사용자 선택(높은 캣타워)'));
  // 바라본 캣타워를 C로 하나 더 든다. 크기·색이 같고 Esc로 내려놓는다.
  expect(await aimItem(page, '캣타워', 1.6)).toBe('캣타워');
  await expect(hud.locator('.walk-aim')).toContainText('C 하나 더');
  await page.keyboard.press('c');
  await expect(hud.locator('.walk-aim')).toContainText('하나 더');
  await expect(hud.locator('.walk-aim')).toContainText(`${tower.dims[0]}×${tower.dims[2]}cm`);
  await page.keyboard.press('Escape');
  // 7번은 방금 고른 캣타워를 다시 든다.
  await page.keyboard.press('7');
  await expect(hud.locator('.walk-aim')).toContainText('높은 캣타워');
  await page.keyboard.press('Escape');
  // 도구에서 가구 찾기를 열고 Esc로 닫으면 도구 단추로 돌아간다.
  const findButton = bar.getByRole('button', { name: /가구 찾기/ });
  await openTools(page);
  await findButton.click();
  await expect(finder).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(finder).toHaveCount(0);
  await expect(toolsButton(page)).toBeFocused();
  await expect(page.locator('.walk-status')).toBeVisible();
  // 닫은 뒤에는 다시 걷고 도구 창으로 든다.
  await page.keyboard.press('2');
  await openTools(page);
  await expect(bar.getByRole('button', { name: /책상/ })).toHaveAttribute('aria-pressed', 'true');
  await closeTools(page);
  await page.keyboard.press('Escape');
  // 방향키로 돌아 걷기 조작이 다시 먹는지 본다(뒤가 막힌 자리일 수 있어 걷기 대신 돌기).
  const here = await walker(page);
  await page.keyboard.down('ArrowLeft');
  await expect.poll(async () => (await walker(page)).yaw).toBeGreaterThan(here.yaw + 0.2);
  await page.keyboard.up('ArrowLeft');
  // 새로고침해도 최근 고른 가구는 7번 칸에 남는다.
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await openTools(page);
  await expect(bar.getByRole('button', { name: /캣타워 높은 캣타워/ })).toBeVisible();
  expect(errors).toEqual([]);
});

// ---------- 1인칭 꾸미기 ----------
const roomColors = (page) =>
  page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return Object.fromEntries(
      [s, ...s.otherRooms].map((r) => [
        r.name,
        { wall: r.room.wallColor, floor: r.room.floorColor },
      ]),
    );
  });
const sofaColor = (page) =>
  page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return [s, ...s.otherRooms].flatMap((r) => r.items).find((i) => i.name === '2인 소파').color;
  });

test('1440px 1인칭 꾸미기로 서 있는 방의 벽·바닥과 바라본 가구 색을 바꾸고 되돌린다', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start26(page);
  await page.getByRole('button', { name: '1인칭으로 걷기' }).click();
  await expect.poll(() => walker(page), { timeout: 15_000 }).not.toBeNull();
  await page.evaluate(() => {
    document.exitPointerLock?.();
    window.__roomggu.app.scenes.three.walkMode.noLock = true;
  });
  const hud = page.locator('.walk-hud');
  // 도구 창 1~6에 가구 그림이 붙는다.
  await openTools(page);
  await expect(hud.locator('.walk-bar-thumb img')).toHaveCount(6);
  await closeTools(page);
  expect(await aimItem(page, '2인 소파', 1.6)).toBe('2인 소파');
  await expect(hud.locator('.walk-aim')).toContainText('T 색');
  const before = await roomColors(page);
  const sofa0 = await sofaColor(page);
  const room = (await walker(page)).room;
  await page.keyboard.press('t');
  const panel = page.getByRole('dialog', { name: '꾸미기' });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(`${room}에서 보는 중`);
  await expect(panel).toContainText('2인 소파');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^2인 소파 색/);
  await expect(hud).toHaveClass(/is-painting/);
  // 꾸미는 동안에는 걷지 않는다.
  const here = await walker(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyW');
  expect((await walker(page)).z).toBeCloseTo(here.z, 5);
  // 서 있는 방의 벽만 바뀌고 다른 공간은 그대로다.
  await panel.getByRole('button', { name: `${room} 벽 세이지` }).click();
  await expect.poll(async () => (await roomColors(page))[room].wall).toBe('#c0cbbb');
  const after = await roomColors(page);
  for (const name of Object.keys(before).filter((n) => n !== room))
    expect(after[name]).toEqual(before[name]);
  await panel.getByRole('button', { name: `${room} 바닥 월넛` }).click();
  await expect.poll(async () => (await roomColors(page))[room].floor).toBe('#93785c');
  await panel.getByRole('button', { name: '2인 소파 색 테라코타' }).click();
  await expect.poll(() => sofaColor(page)).toBe('#bc8065');
  await expect(panel.getByRole('button', { name: '2인 소파 색 테라코타' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // 누를 때마다 실행 취소 한 번이다.
  await panel.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => sofaColor(page)).toBe(sofa0);
  expect((await roomColors(page))[room].floor).toBe('#93785c');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await roomColors(page))[room].floor).toBe(before[room].floor);
  expect((await roomColors(page))[room].wall).toBe('#c0cbbb');
  // 집 전체 스타일도 여기서 고른다.
  await panel.getByRole('button', { name: /북유럽/ }).click();
  await expect.poll(async () => (await roomColors(page))[room].wall).toBe('#bfcbd1');
  // T로 닫으면 다시 걷는다.
  await page.keyboard.press('t');
  await expect(panel).toHaveCount(0);
  await expect(hud).not.toHaveClass(/is-painting/);
  const turn = await walker(page);
  await page.keyboard.down('ArrowLeft');
  await expect.poll(async () => (await walker(page)).yaw).toBeGreaterThan(turn.yaw + 0.2);
  await page.keyboard.up('ArrowLeft');
  // 바라본 가구가 없으면 방만 꾸민다.
  await page.evaluate(() => {
    const w = window.__roomggu.app.scenes.three.walkMode;
    w.pitch = 1.2;
    w.apply();
  });
  await openTools(page);
  await hud.getByRole('button', { name: /꾸미기/ }).click();
  await expect(panel).toContainText('가운데 점을 가구에 맞추고');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(toolsButton(page)).toBeFocused();
  // 들고 있는 동안에는 열지 않는다.
  await page.keyboard.press('2');
  await page.keyboard.press('t');
  await expect(hud.locator('.walk-note')).toContainText('들고 있는 가구를 놓거나');
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Escape');
  // 앉은 채로 열어 앉은 눈높이에서 색을 본다.
  await faceSeat(page, 'chair');
  await page.keyboard.press('e');
  await expect(page.locator('.walk-status')).toContainText('앉아 보는 중');
  await page.keyboard.press('t');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.walk-status')).toContainText('앉아 보는 중');
  // 새로고침해도 바꾼 색이 남는다.
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect((await roomColors(page))[room].wall).toBe('#bfcbd1');
  expect(errors).toEqual([]);
});

test('16형 35cm 틈에서 정면은 멈추고, V와 Q로 시점과 걸음을 바꿔 통과한다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?model=off&intro');
  await page
    .locator('.intro')
    .getByRole('button', { name: /룸 꾸미기 시작|새 구조로 시작/ })
    .click();
  const picks = page.getByRole('group', { name: '가져갈 가구' });
  for (const name of ['슈퍼싱글 침대', '책상'])
    await picks.getByRole('button', { name: new RegExp('^' + name) }).click();
  await page.getByLabel('책상 가로').fill('190');
  await page.getByLabel('책상 깊이').fill('90');
  await page.getByRole('button', { name: '이 구조로 시작' }).click();
  const before = await read(page);
  await page.locator('#walk-start').click();
  const status = page.locator('.walk-status');
  await expect(status).toContainText('현관', { timeout: 15000 });
  const start = await walker(page);
  await page.getByRole('button', { name: /3인칭으로/ }).click();
  await expect(status).toContainText('정면 44cm');
  await expect(page.locator('.walk-gap')).toContainText('35cm');
  await expect(page.locator('.walk-hints')).toContainText('WASD');
  await expect(page.locator('.walk-bar,.walk-cross')).toHaveCount(0);
  expect(await walker(page)).toEqual(start);
  await page.keyboard.press('Delete');
  await expect(page.locator('.walk-note')).toContainText('1인칭으로');
  await page.getByRole('button', { name: /틈 앞에 서기/ }).click();
  await page.keyboard.down('KeyW');
  await expect(page.locator('.walk-note')).toContainText('길이 막혔어요', { timeout: 15000 });
  await page.keyboard.up('KeyW');
  expect((await walker(page)).z).toBeGreaterThan(4.75);
  await page.keyboard.press('KeyQ');
  await expect(status).toContainText('옆걸음');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await walker(page)).z, { timeout: 15000, intervals: [50] })
    .toBeLessThan(4.48);
  await page.keyboard.up('KeyW');
  const inside = await walker(page);
  expect(inside.z).toBeGreaterThan(3.85);
  await page.keyboard.press('KeyQ');
  await expect(page.locator('.walk-note')).toContainText('몸을 돌릴 수 없어요');
  await page.keyboard.press('KeyV');
  await expect(status).toContainText('1인칭');
  await expect(status).toContainText('옆걸음');
  expect(await walker(page)).toEqual(inside);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await walker(page)).z, { timeout: 15000 }).toBeLessThan(3.7);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyV');
  await page.keyboard.press('Escape');
  await expect(status).toHaveCount(0);
  await expect(page.locator('#walk-start')).toBeFocused();
  expect(await read(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('시점을 바꿔도 앉은 자세가 유지되고, 가구를 들거나 글을 입력할 때에는 전환하지 않는다', async ({
  page,
}) => {
  await start26(page);
  await page.locator('#walk-start').click();
  const status = page.locator('.walk-status');
  await expect(status).toContainText('현관', { timeout: 15000 });
  await openTools(page);
  await page.getByRole('button', { name: '상담', exact: true }).click();
  await page.locator('#chat-input').pressSequentially('vqg');
  await page.getByRole('button', { name: '걷기로 돌아가기', exact: true }).click();
  await expect(status).toContainText('1인칭');
  await page.locator('main.stage').focus();
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyV');
  await expect(page.locator('.walk-note')).toContainText('가구를 놓거나');
  await expect(page.locator('.walk-aim.is-hold')).toBeVisible();
  await page.keyboard.press('Escape');
  await faceSeat(page, 'chair');
  await page.keyboard.press('KeyE');
  const seated = await walker(page);
  await page.keyboard.press('KeyV');
  await expect(status).toContainText('3인칭');
  await expect(status).toContainText('의자에 앉아');
  expect(await walker(page)).toEqual(seated);
  await page.keyboard.press('KeyE');
  await expect(status).toContainText('서서 보는 중');
  await page.getByRole('button', { name: /1인칭으로$/ }).click();
  await expect(status).toContainText('1인칭');
  expect(
    await page.evaluate(() => {
      const sc = window.__roomggu.app.scenes.three;
      return sc.renderer.localClippingEnabled || sc.scene.children.some((c) => c.userData.avatar);
    }),
  ).toBe(false);
});

test('900px에서 조작판 없이 화면 전체를 쓰고 G·W·Q로 틈을 지난 뒤 시선과 배치를 복구한다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 720 });
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto('/?model=off&intro');
  await page
    .locator('.intro')
    .getByRole('button', { name: /룸 꾸미기 시작|새 구조로 시작/ })
    .click();
  const picks = page.getByRole('group', { name: '가져갈 가구' });
  for (const name of ['슈퍼싱글 침대', '책상'])
    await picks.getByRole('button', { name: new RegExp('^' + name) }).click();
  await page.getByLabel('책상 가로').fill('190');
  await page.getByLabel('책상 깊이').fill('90');
  await button('이 구조로 시작').click();
  const before = await read(page);
  await page.locator('#walk-start').click();
  await expect(page.locator('.walk-gap')).toContainText('35cm', { timeout: 15000 });
  const checkView = async () => {
    await expect(page.locator('.studio-bar')).toBeHidden();
    await expect(page.locator('.walk-panel,.walk-pad,.walk-bar')).toHaveCount(0);
    await expect(
      page.locator('.walk-hud').getByRole('button', {
        name: /^(앞으로 걷기|뒤로 걷기|왼쪽으로 돌기|오른쪽으로 돌기|옆걸음|앞의 자리에 앉기)$/,
      }),
    ).toHaveCount(0);
    const viewport = page.locator('#viewport-3d');
    await expect.poll(async () => (await viewport.boundingBox()).width).toBeGreaterThanOrEqual(899);
    const screen = await page.locator('.walk-screen').boundingBox();
    expect(screen.y).toBe(0);
    expect(screen).toEqual(await viewport.boundingBox());
  };
  await checkView();
  await expect(page.locator('.walk-hints')).toContainText('WASD');
  await openTools(page);
  for (const label of ['가구 찾기', '꾸미기', '시선 초기화', '상담'])
    await expect(button(label)).toBeInViewport({ ratio: 1 });
  await closeTools(page);
  await page.keyboard.press('KeyG');
  await expect(page.locator('.walk-status')).toContainText('3인칭');
  await checkView();
  await expect(page.locator('.walk-hints span')).toHaveText(['W 앞으로', 'Q 옆걸음']);
  await expect(page.locator('.walk-gap')).not.toContainText('틈 앞에 서기');
  await expect(page.locator('.walk-note')).toHaveCount(0);
  const holdUntil = async (check) => {
    await page.keyboard.down('KeyW');
    try {
      await check();
    } finally {
      await page.keyboard.up('KeyW');
    }
  };
  await holdUntil(() =>
    expect(page.locator('.walk-note')).toContainText('길이 막혔어요', { timeout: 15000 }),
  );
  await expect(page.locator('.walk-hints')).not.toContainText('WASD');
  await expect(page.locator('.walk-hints')).not.toContainText('E 앉기');
  await page.keyboard.press('KeyQ');
  await holdUntil(() =>
    expect
      .poll(async () => (await walker(page)).z, { timeout: 15000, intervals: [50] })
      .toBeLessThan(4.44),
  );
  const stopped = await walker(page);
  await page.waitForTimeout(300);
  expect(await walker(page)).toEqual(stopped);
  await button('1인칭으로').click();
  await openTools(page);
  await button('시선 초기화').click();
  expect(await page.evaluate(() => window.__roomggu.app.scenes.three.walkMode.pitch)).toBeCloseTo(
    -0.05,
  );
  expect(await walker(page)).toEqual(stopped);
  await button('단축키').click();
  await expect(page.getByRole('dialog', { name: '단축키' })).toBeVisible();
  await button('단축키 닫기').click();
  await expect(button('단축키')).toBeFocused();
  await button('1인칭 나가기').click();
  await expect(page.getByRole('banner').getByRole('button', { name: '2D' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await read(page)).toEqual(before);
});

test('드래그는 시선만 바꾸고 가구를 겨누면 필요한 키만 안내한다', async ({ page }) => {
  await start26(page);
  await page.locator('#walk-start').click();
  await page.waitForFunction(() => window.__roomggu.app.scenes.three?.walkMode?.ready);
  const before = await items(page);
  const start = await walker(page);

  const canvas = await page.locator('#viewport-3d canvas').boundingBox();
  const x = canvas.x + canvas.width / 2,
    y = canvas.y + canvas.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 92, y + 64, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => !!document.pointerLockElement)).toBe(false);
  const afterDrag = await walker(page);
  expect(afterDrag.x).toBe(start.x);
  expect(afterDrag.z).toBe(start.z);
  expect(Math.abs(afterDrag.yaw - start.yaw)).toBeGreaterThan(0.15);
  await aimItem(page, '의자');
  const aim = page.locator('.walk-aim');
  await expect(aim.getByRole('button')).toHaveCount(0);
  await expect(aim).toContainText('C 하나 더');
  await page.keyboard.press('KeyC');
  const angle = () => page.evaluate(() => window.__roomggu.app.scenes.three.walkMode.hold.angle);
  const a = await angle();
  await expect(aim).toContainText('R 돌리기');
  await page.keyboard.press('KeyR');
  expect(await angle()).toBe((a + 90) % 360);
  await page.keyboard.press('Escape');
  await expect(page.locator('.walk-aim.is-hold')).toHaveCount(0);
  expect(await items(page)).toEqual(before);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.walk-hud')).toHaveCount(0);
  await expect(page.locator('#chat-input')).toBeVisible();
});
