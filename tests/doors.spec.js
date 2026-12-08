import { test, expect } from '@playwright/test';
import { pickSpace } from './space-picker.js';
import { readFile } from 'node:fs/promises';
import { makeItem, freshState, spaces } from '../src/data.js';
import { roomOpenings } from '../src/floorplan.js';
import { addSpace, switchSpace } from '../src/app/ops.js';

// 연결 문을 화면에서 직접 옮기고, 폭·여는 방향을 바꾸고, 막았다가 다시 내는 흐름.
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('room-ggu-v2')));
const frames = (page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
async function openHouse(page, size) {
  if (size) await page.setViewportSize(size);
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  // 원룸 오른쪽에 화장실을 붙이고 집 전체 2D로 본다.
  await page.evaluate(() => window.__roomggu.store.attachBathroom());
  await page.waitForFunction(() => window.__roomggu.app.scenes.house.scale > 0);
  await frames(page);
  const s = await stored(page);
  return { studio: s.roomId, bath: s.otherRooms[0].roomId };
}
// 문 가운데의 화면 좌표. 시트 크기나 글꼴이 늦게 잡히면 도면이 한 번 더 그려지므로 자리가 멈춘 뒤의 값을 쓴다.
async function doorAnchor(page, ids) {
  const read = () => page.evaluate((ids) => window.__roomggu.app.scenes.house.doorAnchor(ids), ids);
  let last = await read();
  for (let i = 0; i < 20; i++) {
    await frames(page);
    const now = await read();
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
  return last;
}
for (const [width, height] of [
  [1440, 900],
  [1024, 900],
  [900, 900],
  [390, 844],
  [320, 640],
]) {
  test(`문 앞을 막는 가구 찾기와 이동을 되돌리기 (${width}px)`, async ({ page }) => {
    const state = freshState();
    const room = state.roomId;
    addSpace(state, 'bathroom', 'right');
    switchSpace(state, room);
    const [door] = roomOpenings(spaces(state), state.floorplan, room);
    const chair = { ...makeItem('chair'), x: door.x - 0.27, z: door.z, name: '문 앞 의자' };
    const desk = { ...makeItem('desk'), x: -1, z: 1, name: '책상' };
    Object.assign(state, { view: '2d', scope: 'room', items: [chair, desk] });
    await page.setViewportSize({ width, height });
    await page.addInitScript((s) => localStorage.setItem('room-ggu-v2', JSON.stringify(s)), state);
    await page.goto('/?model=off');
    const warning = page.locator('#warning');
    const find = warning.getByRole('button', { name: '문 앞을 막는 가구 찾기' });
    await expect(warning).toContainText('문 앞을 막는 가구 1개');
    await expect(find).toBeInViewport();
    expect((await find.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await find.press('Enter');
    const bar = page.getByRole('group', { name: '문 앞 의자 도구' });
    await expect(bar).toBeVisible();
    if (width < 900) {
      // CSS 글꼴과 좌표 반올림에 따라 8px 여백에 1px 이내의 차이가 날 수 있다.
      await expect.poll(async () => (await bar.boundingBox()).x).toBeGreaterThanOrEqual(7);
      const { x, width: barWidth } = await bar.boundingBox();
      expect(x + barWidth).toBeLessThanOrEqual(width - 7);
      for (const button of await bar.getByRole('button').all()) {
        const box = await button.boundingBox();
        // Firefox는 변환된 44px 경계를 부동소수점 오차로 조금 작게 보고한다.
        expect(box.width).toBeGreaterThanOrEqual(44 - 0.001);
        expect(box.height).toBeGreaterThanOrEqual(44 - 0.001);
      }
    }
    expect((await stored(page)).items).toEqual(state.items);
    if (width === 1440 || width === 320)
      await page.screenshot({ path: `test-results/door-warning-${width}.png` });
    await warning.getByRole('button', { name: '자동 정리' }).click();
    await expect(warning).toHaveCount(0);
    expect((await stored(page)).items[0]).not.toEqual(chair);
    expect((await stored(page)).items[1]).toEqual(desk);
    await page.getByRole('button', { name: '실행 취소', exact: true }).click();
    await expect(warning).toBeVisible();
    expect((await stored(page)).items).toEqual(state.items);
    await expect(page.locator('#chat-input')).toBeInViewport();
  });
}

test('움직일 수 없는 가구의 자동 정리는 이전 실행 취소와 다시 실행을 보존한다', async ({
  page,
}) => {
  const state = freshState();
  const tall = { ...makeItem('wardrobe'), dims: [100, 270, 55], name: '높은 옷장' };
  Object.assign(state, { view: '2d', items: [tall] });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((s) => localStorage.setItem('room-ggu-v2', JSON.stringify(s)), state);
  await page.goto('/?model=off');
  const warning = page.locator('#warning');
  await warning.getByRole('button', { name: '방을 넘는 가구 찾기' }).click();
  await page.getByRole('button', { name: '90도 회전', exact: true }).click();
  expect((await stored(page)).items[0].angle).toBe(90);
  const tidy = warning.getByRole('button', { name: '자동 정리' });
  await tidy.click();
  await expect(page.locator('.msg.assistant').last()).toContainText('옮길 빈자리가 없어요');
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  expect((await stored(page)).items[0].angle).toBe(0);
  await tidy.click();
  await page.getByRole('button', { name: '다시 실행', exact: true }).click();
  expect((await stored(page)).items[0].angle).toBe(90);
});

for (const target of ['furniture', 'room']) {
  test(`평면도의 ${target} 끌기 취소 후 위치와 실행 취소 기록이 돌아온다`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Chrome CDP 터치 취소 검사');
    const state = freshState();
    const chair = makeItem('chair');
    const house = target === 'room';
    if (!house) state.items = [chair];
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((s) => localStorage.setItem('room-ggu-v2', JSON.stringify(s)), state);
    await page.goto('/?model=off');
    const canvas = page.locator('#viewport-house canvas');
    await expect(canvas).toBeVisible();
    const saved = async () => {
      const s = await stored(page);
      return house ? s.floorplan.positions : s.items;
    };
    const live = () =>
      page.evaluate((house) => {
        const s = window.__roomggu.app.state;
        return house ? s.floorplan.positions : s.items;
      }, house);
    const before = await saved();
    const anchor = async () =>
      page.evaluate(
        (id) => window.__roomggu.app.scenes.house.anchor(id, { center: true }),
        house ? state.roomId : chair.id,
      );
    const cdp = await page.context().newCDPSession(page);
    const send = (type, points = []) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(({ x, y }) => ({ x, y, id: 1 })),
      });
    const p = await anchor();
    await send('touchStart', [p]);
    await send('touchMove', [{ x: p.x + 24, y: p.y + 10 }]);
    await expect.poll(live).not.toEqual(before);
    expect(await saved()).toEqual(before);
    if (house) {
      const ready = page.waitForEvent('download');
      await page.evaluate(() => window.__roomggu.store.exportJSON());
      const download = await ready;
      const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
      expect(exported.floorplan.positions).toEqual(before);
    }
    await send('touchCancel');
    expect(await saved()).toEqual(before);
    expect(await page.evaluate(() => window.__roomggu.app.history)).toHaveLength(0);
    await frames(page);
    const next = await anchor();
    await send('touchStart', [next]);
    await send('touchMove', [{ x: next.x + 24, y: next.y + 10 }]);
    await expect.poll(live).not.toEqual(before);
    await send('touchEnd');
    expect(await saved()).not.toEqual(before);
    await page.getByRole('button', { name: '실행 취소', exact: true }).click();
    expect(await saved()).toEqual(before);
    await cdp.detach();
  });
}

test('평면도에서 문을 끌고 폭·여는 방향을 바꾼다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { studio, bath } = await openHouse(page);
  const ids = [studio, bath];
  expect((await stored(page)).floorplan.doors).toBeUndefined();
  const scale = await page.evaluate(() => window.__roomggu.app.scenes.house.scale);
  let p = await doorAnchor(page, ids);
  // 문 위에서는 벽을 따라 움직인다는 커서가 된다.
  await page.mouse.move(p.x, p.y);
  expect(
    await page.evaluate(() => document.querySelector('#viewport-house canvas').style.cursor),
  ).toBe('ns-resize');
  // 누르면 문 막대가 뜬다. 폭 80cm는 가정값이라 점선 칩이다.
  await page.mouse.click(p.x, p.y);
  const bar = page.locator('[data-door-bar]');
  await expect(bar).toBeVisible();
  await expect(bar.locator('[data-door-width]')).toHaveText('문 80cm');
  await expect(bar.locator('[data-door-width]')).toHaveClass(/is-draft/);
  // 막대는 문을 가리지 않는다.
  const box = await bar.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(p.y - p.half);
  // 벽을 따라 아래로 50cm 끈다. 벽 끝에서 5cm 단위로 맞는다.
  p = await doorAnchor(page, ids);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 2, p.y + 0.25 * scale, { steps: 4 });
  await page.mouse.move(p.x + 2, p.y + 0.5 * scale, { steps: 4 });
  await page.mouse.up();
  let s = await stored(page);
  expect(s.floorplan.doors).toHaveLength(1);
  expect(s.floorplan.doors[0].offset).toBeCloseTo(0.5, 1);
  expect(Math.round(s.floorplan.doors[0].offset * 100) % 5).toBe(0);
  const offset = s.floorplan.doors[0].offset;
  const moved = await doorAnchor(page, ids);
  expect(moved.y - p.y).toBeCloseTo(offset * scale, 0);
  // 폭을 두 번 늘리면 직접 정한 값이 되어 노란 줄자 칩으로 바뀐다.
  await page.getByRole('button', { name: '문 폭 5cm 늘리기' }).click();
  await page.getByRole('button', { name: '문 폭 5cm 늘리기' }).click();
  await expect(bar.locator('[data-door-width]')).toHaveText('문 90cm');
  await expect(bar.locator('[data-door-width]')).toHaveClass(/is-set/);
  await page.getByRole('button', { name: '문 여는 방향 바꾸기' }).click();
  s = await stored(page);
  expect(s.floorplan.doors[0]).toMatchObject({ width: 0.9, flip: true });
  const changed = await doorAnchor(page, ids);
  expect(changed.y - moved.y).toBeCloseTo((s.floorplan.doors[0].offset - offset) * scale, 1);
  expect(changed.half).toBeCloseTo(0.45 * scale, 1);
  // 새로고침해도 문 설정이 남는다.
  const before = s.floorplan.doors;
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect((await stored(page)).floorplan.doors).toEqual(before);
  expect(errors).toEqual([]);
});

test('문을 막으면 벽이 이어지고 집 전체 도구에서 다시 내거나 숫자로 맞춘다', async ({ page }) => {
  const { studio, bath } = await openHouse(page);
  const ids = [studio, bath];
  const p = await doorAnchor(page, ids);
  await page.mouse.click(p.x, p.y);
  await page.locator('[data-door-bar] [data-door-close]').click();
  await expect(page.locator('[data-door-bar]')).toHaveCount(0);
  let s = await stored(page);
  expect(s.floorplan.doors[0].closed).toBe(true);
  expect(await doorAnchor(page, ids)).toBeNull();
  await expect(page.locator('.event').last()).toContainText('문을 막았어요');
  // 실행 취소로 되돌아오고, 다시 실행하면 막힌다.
  await page.locator('#undo').click();
  expect((await stored(page)).floorplan.doors).toBeUndefined();
  await page.locator('#redo').click();
  expect((await stored(page)).floorplan.doors[0].closed).toBe(true);
  // 집 전체 도구의 문 목록에서 다시 낸다.
  await page.getByRole('button', { name: '도구 열기' }).click();
  await page.locator('[data-tool=floorplan]').click();
  const list = page.locator('.house-doors').last();
  await expect(list.locator('summary')).toContainText('문 0개, 막은 벽 1곳');
  // 문을 막은 뒤에는 다시 낼 수 있게 문 목록이 펼쳐져 있다.
  await expect(list).toHaveAttribute('open', '');
  await list.locator('[data-door-open]').click();
  await expect(list.locator('summary')).toContainText('문 1개');
  s = await stored(page);
  expect(s.floorplan.doors).toBeUndefined();
  // 위치를 숫자로 넣으면 그대로 반영하고(5cm에 맞추지 않는다) 직접 정한 값으로 표시한다.
  const position = list.getByRole('textbox', { name: /문 위치/ });
  await expect(position).toHaveValue('70');
  await position.fill('23');
  await position.blur();
  s = await stored(page);
  // 맞닿은 벽 220cm의 가운데(110cm)에서 문 가운데(23 + 40cm)까지.
  expect(s.floorplan.doors[0].offset).toBeCloseTo(-0.47, 2);
  await expect(list.locator('.stepper').first().locator('.tape')).toHaveText('직접 정한 값');
  // 벽보다 넓은 문은 받지 않고 이유를 알린다.
  const width = list.getByRole('textbox', { name: /문 폭$/ });
  await expect(list.locator('.stepper').nth(1).locator('.tape')).toHaveText('가정값');
  await width.fill('300');
  await width.blur();
  await expect(list.locator('.field-error')).toContainText('60~120cm');
  expect((await stored(page)).floorplan.doors[0].width).toBeUndefined();
  await width.fill('70');
  await width.blur();
  s = await stored(page);
  expect(s.floorplan.doors[0].width).toBe(0.7);
  await expect(list.locator('.stepper').nth(1).locator('.tape')).toHaveText('직접 정한 값');
  // 폭을 줄여도 벽 끝에서의 거리는 그대로다.
  await expect(position).toHaveValue('23');
  // 자동으로 되돌리면 설정이 사라진다.
  await list.getByRole('button', { name: '자동으로 되돌리기' }).click();
  expect((await stored(page)).floorplan.doors).toBeUndefined();
  await expect(position).toHaveValue('70');
});

for (const size of [
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test.describe(`모바일 ${size.width}`, () => {
    test.use({ hasTouch: true, isMobile: true, viewport: size });
    // 손가락 입력은 Chrome의 개발자 도구 프로토콜로 보낸다. 다른 엔진에서는 건너뛴다.
    test.skip(({ browserName }) => browserName !== 'chromium', 'Chrome 전용 터치 입력');
    test('손가락으로 문을 눌러 막대를 띄우고 끌어 옮긴다', async ({ page }) => {
      const { studio, bath } = await openHouse(page);
      const ids = [studio, bath];
      const p = await doorAnchor(page, ids);
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
        });
      // 손가락은 문 가운데를 정확히 누르지 못한다.
      await touch('touchStart', p.x + 8, p.y + 6);
      await touch('touchEnd');
      const bar = page.locator('[data-door-bar]');
      await expect(bar).toBeVisible();
      const box = await bar.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      // 막대와 밀려난 이름표가 문을 덮지 않아 바로 끌 수 있다.
      expect(box.y + box.height).toBeLessThanOrEqual(p.y - p.half);
      await touch('touchStart', p.x + 6, p.y);
      for (let i = 1; i <= 8; i++) await touch('touchMove', p.x + 6, p.y + i * 5);
      await touch('touchEnd');
      const s = await stored(page);
      expect(s.floorplan.doors[0].offset).toBeGreaterThan(0.2);
      await expect(bar).toBeVisible();
    });
  });
}

test('문을 벽 없이 튼 통로로 바꾸고 막대에서 다시 문으로 되돌린다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { studio, bath } = await openHouse(page);
  const ids = [studio, bath];
  await page.getByRole('button', { name: '도구 열기' }).click();
  await page.locator('[data-tool=floorplan]').click();
  const list = page.locator('.house-doors').last();
  await list.locator('summary').click();
  await list.getByRole('button', { name: '벽 없이 트기' }).click();
  await expect(list.locator('summary')).toContainText('문 0개, 트인 통로 1곳');
  await expect(list).toContainText('벽 없이 트임');
  expect((await stored(page)).floorplan.doors).toEqual([{ rooms: ids, open: true }]);
  // 통로를 누르면 폭·여는 방향 대신 문으로 바꾸기와 벽으로 막기만 보인다.
  await page.evaluate((ids) => window.__roomggu.store.pickDoor(ids), ids);
  const bar = page.locator('[data-door-bar]');
  await expect(bar).toContainText('트인 통로');
  await expect(bar.getByRole('button', { name: '문 폭 5cm 늘리기' })).toHaveCount(0);
  // 3D와 1인칭에서도 오류 없이 그린다.
  await page.evaluate(() => window.__roomggu.store.setThree(true));
  await frames(page);
  await page.evaluate(() => window.__roomggu.store.setThree(false));
  await page.evaluate((ids) => window.__roomggu.store.pickDoor(ids), ids);
  await bar.getByRole('button', { name: '문으로 바꾸기' }).click();
  await expect(list.locator('summary')).toContainText('문 1개');
  expect((await stored(page)).floorplan.doors).toBeUndefined();
  // 실행 취소로 통로가 돌아온다.
  await page.locator('#undo').click();
  expect((await stored(page)).floorplan.doors).toEqual([{ rooms: ids, open: true }]);
  expect(errors).toEqual([]);
});

test('지우지 말라는 연결 문은 그대로 두고 실제 닫기 요청은 실행한다', async ({ page }) => {
  const { studio, bath } = await openHouse(page);
  const ids = [studio, bath];
  const before = await stored(page);
  const say = async (text) => {
    const input = page.locator('#chat-input');
    await input.fill(text);
    await input.press('Enter');
  };
  for (const text of ['연결 문 없애지 말아줘', '화장실 문을 막지 말아줘']) {
    await say(text);
    await expect(page.locator('.msg.assistant').last()).toContainText('그대로 뒀어요');
    expect(await stored(page)).toEqual(before);
    expect(await doorAnchor(page, ids)).not.toBeNull();
  }
  await say('화장실 문을 막아줘');
  await expect(page.locator('.msg.assistant').last()).toContainText('막았어요');
  expect((await stored(page)).floorplan.doors[0].closed).toBe(true);
});

test('다른 방을 보고 있어도 이름을 말한 방의 문만 바꾼다', async ({ page }) => {
  const { studio, bath } = await openHouse(page);
  const bedroom = await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    store.addSpace('bedroom', { side: 'left' });
    store.renameRoom('작업 서재');
    return app.state.roomId;
  });
  const say = async (text) => {
    await page.locator('#chat-input').fill(text);
    await page.locator('#chat-input').press('Enter');
  };
  await say('화장실 문을 막아줘');
  const closed = (await stored(page)).floorplan.doors;
  expect(closed).toHaveLength(1);
  expect(closed[0].rooms).toEqual(expect.arrayContaining([studio, bath]));
  expect(closed[0].closed).toBe(true);
  await expect(page.locator('.msg.assistant').last()).toContainText('막았어요');
  expect(await doorAnchor(page, [studio, bedroom])).not.toBeNull();

  await pickSpace(page.getByRole('button', { name: '선택한 방', exact: true }), bath);
  await say('작업 서재 문 너비를 90cm로');
  const width = (await stored(page)).floorplan.doors.find((d) => !d.closed);
  expect(width.rooms).toEqual(expect.arrayContaining([studio, bedroom]));
  expect(width.width).toBe(0.9);
  await expect(page.locator('.msg.assistant').last()).toContainText('90cm로 바꿨어요');

  const before = await stored(page);
  await say('없는 게스트룸 문을 막아줘');
  await expect(page.locator('.msg.assistant').last()).toContainText('방 이름');
  expect(await stored(page)).toEqual(before);
});
