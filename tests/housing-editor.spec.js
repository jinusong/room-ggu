import { test, expect } from '@playwright/test';
const bed = {
  id: 'transfer-bed',
  type: 'bed',
  name: '내 침대',
  dims: [100, 55, 200],
  sources: ['배치 입력값', '유형 기본값', '배치 입력값'],
  color: '#bc8065',
  x: 0.69,
  z: 0.0675,
  angle: 270,
};
const source = (type) => `/?notice=2015122300020960&type=${type}`;
async function prepare(page, type = '16A') {
  await page.addInitScript(
    ({ bed, type }) => {
      localStorage.setItem('room-ggu-model', 'off');
      localStorage.setItem('room-ggu-housing-s12-v1-' + type, JSON.stringify([bed]));
    },
    { bed, type },
  );
  await page.goto('/');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => window.__roomggu.store.setRoomDim('w', 5.5));
  const before = await page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
  await page.goto(source(type));
  await page.getByRole('button', { name: '룸꾸로 불러오기 · 3D' }).click();
  return before;
}
for (const [width, type] of [
  [1440, '16A'],
  [1024, '26A'],
  [900, '16A'],
  [390, '26A'],
  [320, '16A'],
]) {
  test(`${width}px ${type} 도면·가구를 룸꾸 3D로 옮기고 되돌린다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width < 400 ? 844 : 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const before = await prepare(page, type);
    const dialog = page.getByRole('dialog', { name: '룸꾸에서 3D로 꾸미기' });
    await expect(dialog).toContainText('직사각형 공간');
    await expect(dialog).toContainText('실행 취소 한 번');
    await page.screenshot({ path: `/tmp/housing-editor-confirm-${width}.png` });
    await dialog.getByRole('button', { name: '불러와서 3D 보기' }).click();
    await expect(page).toHaveURL(/editor=free/);
    await page.waitForFunction(
      () => window.__roomggu?.ready() && !!window.__roomggu.app.scenes.three,
    );
    expect(await page.evaluate(() => window.__roomggu.app.view.three)).toBe(true);
    const state = await page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
    expect(state.otherRooms).toHaveLength(4);
    expect(state.items.find((i) => i.id === bed.id)).toEqual(bed);
    expect(
      await page.evaluate(
        (type) => JSON.parse(localStorage.getItem('room-ggu-housing-s12-v1-' + type)),
        type,
      ),
    ).toEqual([bed]);
    await expect(page.locator('#chat-input')).toBeInViewport();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/tmp/housing-editor-three-${width}.png` });
    await page.evaluate(() => window.__roomggu.store.undo({ quiet: true }));
    expect(
      await page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state))),
    ).toEqual(before);
    expect(errors).toEqual([]);
  });
}
test('취소와 준비 중 취소는 기존 배치를 바꾸지 않는다', async ({ page }) => {
  await prepare(page);
  const before = await page.evaluate(() => localStorage.getItem('room-ggu-v2'));
  await page.getByRole('dialog').getByRole('button', { name: '취소', exact: true }).click();
  await expect(page.getByRole('button', { name: '룸꾸로 불러오기 · 3D' })).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('room-ggu-v2'))).toBe(before);
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route(/\/assets\/App-[^/]+\.js/, async (route) => {
    await gate;
    await route.continue();
  });
  await page.getByRole('button', { name: '룸꾸로 불러오기 · 3D' }).click();
  await page.getByRole('button', { name: '불러와서 3D 보기' }).click();
  await expect(page.getByRole('button', { name: '룸꾸 준비 중…' })).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: '취소', exact: true }).click();
  const loaded = page.waitForResponse(/\/assets\/App-[^/]+\.js/);
  release();
  await loaded;
  await expect(page.getByRole('heading', { name: '16A 평면도' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('room-ggu-v2'))).toBe(before);
});
test('WebGL·저장소가 없어도 도면은 2D로 불러온다', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { get: () => undefined, configurable: true });
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return /webgl/.test(type) ? null : context.call(this, type, ...args);
    };
    Storage.prototype.setItem = () => {
      throw Error('blocked');
    };
  });
  await page.goto(source('16A'));
  await page.getByRole('button', { name: '룸꾸로 불러오기 · 3D' }).click();
  await page.getByRole('button', { name: '불러와서 3D 보기' }).click();
  await page.waitForFunction(() => window.__roomggu?.ready() && !window.__roomggu.app.view.three);
  expect(await page.evaluate(() => window.__roomggu.app.state.otherRooms.length)).toBe(4);
  await expect(page.locator('#chat-input')).toBeVisible();
});

test('뒤로·앞으로 이동과 새로고침 뒤에도 불러온 집을 이어 꾸민다', async ({ page }) => {
  await prepare(page, '26A');
  await page.getByRole('button', { name: '불러와서 3D 보기' }).click();
  await page.waitForFunction(() => window.__roomggu?.ready() && window.__roomggu.app.scenes.three);
  const id = await page.evaluate(() => window.__roomggu.app.state.roomId);
  await page.goBack();
  await expect(page.getByRole('heading', { name: '26A 평면도' })).toBeVisible();
  await page.goForward();
  await page.waitForFunction(() => window.__roomggu?.ready() && window.__roomggu.app.scenes.three);
  expect(await page.evaluate(() => window.__roomggu.app.state.roomId)).toBe(id);
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect(await page.evaluate(() => window.__roomggu.app.state.roomId)).toBe(id);
  await page.locator('[data-view="3d"]').click();
  await page.waitForFunction(() => !!window.__roomggu.app.scenes.three);
  expect(
    await page.evaluate(
      () => window.__roomggu.app.state.items.find((i) => i.id === 'transfer-bed').angle,
    ),
  ).toBe(270);
});

test('편집기 준비 실패는 원본 가구와 기존 룸꾸 배치를 보존한다', async ({ page }) => {
  await prepare(page);
  const before = await page.evaluate(() => localStorage.getItem('room-ggu-v2'));
  await page.route(/\/assets\/App-[^/]+\.js/, (route) => route.abort('failed'));
  await page.getByRole('button', { name: '불러와서 3D 보기' }).click();
  await expect(page.getByRole('alert')).toContainText('기존 배치는 유지했어요');
  expect(await page.evaluate(() => localStorage.getItem('room-ggu-v2'))).toBe(before);
  await page.getByRole('dialog').getByRole('button', { name: '취소', exact: true }).click();
  await expect(page.locator('[data-furniture="bed"]')).toHaveCount(1);
});
