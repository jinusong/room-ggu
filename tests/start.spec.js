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
    // 첫 방문은 인트로부터 연다. 단추에 포커스가 있어 Enter로 바로 시작 창을 연다.
    const intro = page.getByRole('main', {
      name: '새 방에 내 침대와 책상을 둘 다 놓을 수 있을까요?',
    });
    await expect(intro).toBeVisible();
    await expect(intro.getByRole('button', { name: '룸 꾸미기 시작' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(intro).toHaveCount(0);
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

test('평면도 사진에서 찾은 방을 고치고 어림한 가로를 확인해 시작한다', async ({
  page,
  context,
}) => {
  // 글자 인식 파일을 받을 수 없는 환경: 방 경계는 읽고 가로는 가장 큰 공간 넓이로 거칠게 어림해 채운다.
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
  const width = dialog.getByLabel('도면의 전체 가로 (cm)');
  // 치수를 읽지 못해도 가로를 채워 바로 시작할 수 있다. 어디서 얻은 값인지 옆에 적는다.
  await expect(width).not.toHaveValue('');
  await expect(dialog.locator('.start-width-tag')).toHaveText('거칠게 어림');
  await expect(start).toBeEnabled();
  const rough = Number(await width.inputValue());
  expect(rough).toBeGreaterThanOrEqual(150);
  // 방 이름을 고르면 그 방의 흔한 넓이로 다시 어림한다.
  await dialog.getByRole('combobox', { name: '1번 공간 이름' }).selectOption('욕실');
  await expect(dialog.locator('.start-width-tag')).toHaveText('방 넓이로 어림');
  await expect(dialog.locator('#start-width-help')).toContainText('욕실 넓이로 어림');
  // 비우면 버튼이 꺼지고 칸과 안내가 함께 알린다. 값을 넣으면 다시 켜지고 직접 넣은 값은 어림으로 덮지 않는다.
  await width.fill('');
  await expect(start).toBeDisabled();
  await expect(width).toHaveAttribute('aria-invalid', 'true');
  await width.fill('90');
  await expect(dialog.locator('#start-width-help')).toContainText('150~1500cm');
  await width.fill('500');
  await expect(start).toBeEnabled();
  await expect(dialog.locator('.start-width-tag')).toHaveCount(0);
  await dialog.getByRole('combobox', { name: '2번 공간 이름' }).selectOption('침실');
  await expect(width).toHaveValue('500');
  await dialog.getByRole('combobox', { name: '2번 공간 이름' }).selectOption('공간');
  await expect(dialog.locator('figcaption')).toContainText('공간 3개');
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
  await page.getByRole('button', { name: '룸 꾸미기 시작' }).click();
  await page.getByRole('button', { name: '지금 방 그대로 두기' }).click();
  await page.locator('#chat-input').fill('거실 가로 4m 세로 3m');
  await page.locator('#chat-input').press('Enter');
  await expect.poll(() => page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(4);
});

test('16형에서 책상 실측값을 유지해 침대 대안을 적용하고 저장·복원한다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/?model=off');
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  const mine = dialog.getByRole('group', { name: '가져갈 가구' });
  const before = await read(page);
  await mine.getByRole('button', { name: /^퀸 침대/ }).click();
  await mine.getByRole('button', { name: /^책상/ }).click();
  const width = dialog.getByLabel('책상 가로');
  await width.fill('200');
  await page.keyboard.press('Tab');
  await expect(dialog.getByLabel('책상 깊이')).toBeFocused();
  await dialog.getByLabel('책상 깊이').fill('90');
  await expect(dialog.locator('.start-foot')).toContainText('이번 배치에서 빠져요 · 책상');
  await expect(dialog.locator('.start-measure')).toContainText('빈자리를 찾지 못했어요');
  const swap = dialog.getByRole('button', { name: /슈퍼싱글 침대.*모두 놓기/ });
  await expect(swap).toBeInViewport({ ratio: 0.99 });
  await expect(mine.getByRole('button', { name: /^퀸 침대/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await swap.focus();
  await page.keyboard.press('Enter');
  const select = dialog.getByRole('combobox', { name: '가구 선택' });
  await expect(select).toBeFocused();
  await expect(select).toHaveValue('bed-super');
  await expect(dialog.locator('.start-measure-note')).toContainText('책상과 간격 약 25cm');
  await expect(swap).toHaveCount(0);
  await select.selectOption('desk');
  await expect(select).toBeFocused();
  await expect(width).toHaveValue('200');
  await expect(dialog.getByLabel('책상 깊이')).toHaveValue('90');
  await expect(dialog.locator('.start-item.is-editing')).toHaveCount(1);
  await width.fill('160');
  await expect(dialog.locator('.start-measure-note')).toContainText('슈퍼싱글 침대와 간격 약 65cm');
  await dialog.getByRole('tab', { name: '방 개수로 만들기' }).click();
  await expect(width).toHaveValue('160');
  await dialog.getByRole('tab', { name: '행복주택 평수' }).click();
  expect(await read(page)).toEqual(before);
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  const applied = await read(page);
  const desk = applied.items.find((i) => i.type === 'desk');
  expect(desk.dims).toEqual([160, 74, 90]);
  expect(desk.sources).toEqual(['사용자 설정', '시작 가구 기본 크기', '사용자 설정']);
  expect(applied.items.map((i) => i.name)).toEqual(['슈퍼싱글 침대', '책상']);
  await page.evaluate(() => window.__roomggu.store.undo({ quiet: true }));
  expect(await read(page)).toEqual(before);
  await page.evaluate(() => window.__roomggu.store.redo({ quiet: true }));
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect(await read(page)).toEqual(applied);
});

test('치수 오류를 고치거나 초기화하고 집 옵션에 입력한 한 축만 직접 설정으로 남긴다', async ({
  page,
}) => {
  await page.goto('/?model=off');
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog');
  const start = dialog.getByRole('button', { name: '이 구조로 시작' });
  await dialog.getByRole('radio', { name: /^36형/ }).click();
  await dialog
    .getByRole('group', { name: '집 옵션' })
    .getByRole('button', { name: /냉장고/ })
    .click();
  const width = dialog.getByLabel('냉장고 가로');
  for (const input of ['', '0', '1501', '33.35', '1e2']) {
    await width.fill(input);
    await page.keyboard.press('Tab');
    await expect(width).toHaveAttribute('aria-invalid', 'true');
    await expect(start).toBeDisabled();
    await expect(dialog.locator('#start-size-error')).toContainText('1~1500cm');
  }
  await dialog
    .getByRole('group', { name: '가져갈 가구' })
    .getByRole('button', { name: /책상/ })
    .click();
  await expect(start).toBeDisabled();
  await dialog.getByRole('button', { name: '냉장고 치수 고치기' }).click();
  await expect(width).toHaveValue('1e2');
  await width.fill('1500');
  await expect(dialog.locator('.start-measure-note')).toContainText('방보다 크거나');
  await dialog.getByRole('button', { name: '냉장고 기본 치수로 되돌리기' }).click();
  await expect(width).toHaveValue('60');
  await expect(dialog.locator('.start-measure-note')).toContainText('기본 치수');
  await dialog.getByLabel('냉장고 높이').fill('182,5');
  await expect(start).toBeEnabled();
  await start.click();
  const state = await read(page);
  const fridge = [state, ...state.otherRooms]
    .flatMap((r) => r.items)
    .find((i) => i.type === 'fridge');
  expect(fridge.origin).toBe('home');
  expect(fridge.dims).toEqual([60, 182.5, 65]);
  expect(fridge.sources).toEqual(['시작 가구 기본 크기', '사용자 설정', '시작 가구 기본 크기']);
});
