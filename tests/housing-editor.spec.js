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
async function tabTo(page, target) {
  // macOS WebKit의 기본 설정에서는 Option+Tab이 링크까지 순회한다.
  const allControlsKey =
    process.platform === 'darwin' && page.context().browser()?.browserType().name() === 'webkit'
      ? 'Alt+Tab'
      : 'Tab';
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(allControlsKey);
  }
  await expect(target).toBeFocused();
}

test('키보드로 공고 도면을 찾아 가져오고 3D에서 방을 고른다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?model=off');
  const entry = page.getByRole('link', { name: '행복주택 공고 도면 찾기' });
  await expect(entry).toBeInViewport();
  await tabTo(page, entry);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '행복주택 모집공고' })).toBeFocused();
  await expect(page.getByRole('button', { name: '도면 있는 공고' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const plan = page.getByRole('link', { name: '26A 가구 배치 시작' });
  await expect(plan).toBeInViewport();
  await tabTo(page, plan);
  await page.keyboard.press('Enter');
  const open = page.getByRole('button', { name: '룸꾸로 불러오기 · 3D' });
  await tabTo(page, open);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleDescription(/26A.*실행 취소 한 번/);
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await tabTo(page, dialog.getByRole('button', { name: '불러와서 3D 보기' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main', { name: '집 전체 3D 편집기' })).toBeFocused();
  const picker = page.getByRole('button', { name: '3D로 볼 공간' });
  await expect(picker).toHaveAccessibleDescription('집 전체');
  await tabTo(page, picker);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const chosen = await page.locator('[data-room-option]:focus span').textContent();
  await page.keyboard.press('Enter');
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAccessibleDescription(chosen);
  await expect(page.getByRole('main', { name: chosen + ' 3D 편집기' })).toBeVisible();
});
async function prepare(page, type = '16A') {
  await page.addInitScript(
    ({ bed, type }) => {
      localStorage.setItem('room-ggu-model', 'off');
      localStorage.setItem('room-ggu-housing-s12-v1-' + type, JSON.stringify([bed]));
    },
    { bed, type },
  );
  await page.goto('/?editor=free');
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
  await expect(page.getByRole('button', { name: '룸꾸 준비 중…' })).toBeFocused();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('취소할 수 있어요');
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
  await expect(page.getByRole('main', { name: '집 전체 평면도 편집기' })).toBeFocused();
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

test('3D 준비 중 2D를 선택하면 뒤늦은 3D 연결 오류가 편집을 방해하지 않는다', async ({ page }) => {
  await prepare(page);
  let rejectScene;
  const interrupted = new Promise((resolve) => (rejectScene = resolve));
  await page.route(/\/assets\/scene-[^/]+\.js/, async (route) => {
    await interrupted;
    await route.abort('failed');
  });
  const requested = page.waitForRequest(/\/assets\/scene-[^/]+\.js/);
  await page.getByRole('button', { name: '불러와서 3D 보기' }).click();
  await requested;
  await page.locator('[data-view="2d"]').click();
  const failed = page.waitForEvent('requestfailed', (request) =>
    /\/assets\/scene-/.test(request.url()),
  );
  rejectScene();
  await failed;
  await page.getByRole('button', { name: '선택한 방' }).click();
  await expect(page.getByRole('menu', { name: '선택한 방' })).toBeVisible();
  await expect(page.locator('#toast')).not.toContainText('3D를 불러오지 못했어요');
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
