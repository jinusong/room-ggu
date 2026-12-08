import { test, expect } from '@playwright/test';

const read = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
const names = (page) =>
  page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return [s.name, ...s.otherRooms.map((r) => r.name)];
  });
const items = (page) =>
  page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return [...s.items, ...s.otherRooms.flatMap((r) => r.items)].map((i) => i.name);
  });

// 흰 바탕에 검은 벽만 칠한 합성 평면도(방 3개, 문 틈 2개). 실제 공고 이미지는 테스트에 쓰지 않는다.
const planPng = (page) =>
  page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 800;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 600, 800);
    g.fillStyle = '#141414';
    for (const [x0, y0, x1, y1] of [
      [50, 50, 550, 64],
      [50, 736, 550, 750],
      [50, 50, 64, 750],
      [536, 50, 550, 750],
      [50, 300, 120, 314],
      [200, 300, 550, 314],
      [280, 50, 294, 150],
      [280, 210, 294, 300],
    ])
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
    return c.toDataURL('image/png').split(',')[1];
  });

for (const width of [1440, 1024, 390])
  test(`${width}px 첫 방문에서 행복주택 평수와 가구를 골라 시작하고 되돌린다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 400 ? 844 : 900 });
    await page.addInitScript(() => localStorage.setItem('room-ggu-model', 'off'));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.waitForFunction(() => window.__roomggu?.ready());
    const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('tab', { name: '행복주택 평수' })).toBeFocused();
    await expect(page.locator('.stage')).toHaveJSProperty('inert', true);
    const before = await read(page);
    await dialog.getByRole('radio', { name: /^36형/ }).click();
    await expect(dialog.getByRole('img', { name: /36형/ })).toBeVisible();
    const furniture = dialog.getByRole('group', { name: '같이 놓을 가구' });
    await furniture.getByRole('button', { name: /^슈퍼싱글 침대/ }).click();
    await furniture.getByRole('button', { name: /^싱글 침대/ }).click();
    await expect(furniture.getByRole('button', { name: /^슈퍼싱글 침대/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await furniture.getByRole('button', { name: /^책상/ }).click();
    await expect(dialog.locator('figcaption')).toContainText('가구 2개');
    // 고르는 동안에는 지금 배치가 바뀌지 않는다.
    expect(await read(page)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (width !== 1024) await page.screenshot({ path: `/tmp/room-start-${width}.png` });
    await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await names(page)).toEqual(
      expect.arrayContaining(['거실', '침실', '현관·복도', '욕실', '발코니']),
    );
    expect(await items(page)).toEqual(expect.arrayContaining(['싱글 침대', '책상', '신발장']));
    const applied = await read(page);
    await page.evaluate(() => window.__roomggu.store.undo({ quiet: true }));
    expect(await read(page)).toEqual(before);
    await page.evaluate(() => window.__roomggu.store.redo({ quiet: true }));
    expect(await read(page)).toEqual(applied);
    await page.reload();
    await page.waitForFunction(() => window.__roomggu?.ready());
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await read(page)).toEqual(applied);
    expect(errors).toEqual([]);
  });

test('작업실에서 다시 열어 키보드로 경로를 바꾸고 방 개수로 시작한다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const before = await read(page);
  const open = page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('tab', { name: '방 개수로 만들기' })).toBeFocused();
  await expect(dialog.getByRole('tab', { name: '방 개수로 만들기' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await dialog.getByRole('button', { name: '지금 방 그대로 두기' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await read(page)).toEqual(before);
  await open.click();
  await dialog.getByRole('tab', { name: '방 개수로 만들기' }).click();
  await dialog.getByRole('radio', { name: /^방 3개/ }).click();
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  expect(await names(page)).toEqual(expect.arrayContaining(['침실 1', '침실 2', '침실 3', '거실']));
  await expect(page.getByRole('log').or(page.locator('.thread')).first()).toContainText(
    '방 3개 + 거실 기본 배치로 시작했어요',
  );
});

test('평면도 사진에서 찾은 방을 고치고 가로 치수를 넣어 시작한다', async ({ page, context }) => {
  // 글자 인식 파일을 받을 수 없는 환경: 방 경계는 읽고 이름·치수는 직접 넣게 한다.
  await context.route(/cdn\.jsdelivr\.net|tessdata/, (route) => route.abort());
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await dialog.getByRole('tab', { name: '평면도 사진' }).click();
  const input = dialog.locator('input[type=file]');
  await input.setInputFiles({ name: 'memo.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await expect(dialog.getByRole('alert')).toContainText('평면도 이미지');
  const buffer = Buffer.from(await planPng(page), 'base64');
  await input.setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer });
  const found = dialog.getByRole('list', { name: '찾은 공간' });
  await expect(found.getByRole('listitem')).toHaveCount(3);
  await expect(dialog.getByText(/글자를 읽지 못했어요/)).toBeVisible({ timeout: 30_000 });
  const start = dialog.getByRole('button', { name: '이 구조로 시작' });
  await expect(start).toBeDisabled();
  await dialog.getByLabel('도면의 전체 가로 (cm)').fill('500');
  await expect(dialog.locator('figcaption')).toContainText('공간 3개');
  await dialog.getByRole('combobox', { name: '1번 공간 이름' }).selectOption('욕실');
  await found.getByRole('listitem').nth(1).getByRole('checkbox', { name: '포함' }).uncheck();
  await expect(dialog.locator('figcaption')).toContainText('공간 2개');
  await page.screenshot({ path: '/tmp/room-start-photo-1440.png' });
  await start.click();
  await expect(dialog).toHaveCount(0);
  expect(await names(page)).toHaveLength(2);
  expect(await names(page)).toContain('욕실');
});

test('GPU가 없는 첫 방문도 시작 창을 닫고 바로 말로 방을 고친다', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'gpu', { get: () => undefined, configurable: true }),
  );
  await page.goto('/');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('button', { name: '지금 방 그대로 두기' }).click();
  await page.locator('#chat-input').fill('거실 가로 4m 세로 3m');
  await page.locator('#chat-input').press('Enter');
  await expect.poll(() => page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(4);
});
