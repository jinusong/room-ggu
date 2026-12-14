import { test, expect } from '@playwright/test';

const all = (page) =>
  page.evaluate(() => {
    const s = window.__roomggu.app.state;
    return [s, ...s.otherRooms].flatMap((r) =>
      r.items.map((i) => ({ name: i.name, origin: i.origin || null, room: r.name })),
    );
  });
const intro = (page) =>
  page.getByRole('main', { name: '새 방에 내 침대와 책상을 둘 다 놓을 수 있을까요?' });

test('첫 방문 인트로에서 예시 방부터 둘러보고 로고로 다시 열어 이어서 꾸민다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('room-ggu-model', 'off'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await expect(intro(page)).toBeVisible();
  // 누구를 위한 도구인지와 확인할 것 세 가지가 첫 화면에 있다.
  await expect(intro(page)).toContainText('행복주택·원룸 입주를 앞둔 1인 가구');
  await expect(intro(page).getByRole('listitem')).toHaveCount(3);
  await expect(intro(page).getByRole('img')).toHaveCount(3);
  await expect(page.locator('.stage')).toHaveJSProperty('inert', true);
  await intro(page).getByRole('button', { name: '예시 방부터 둘러보기' }).click();
  await expect(intro(page)).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '어떻게 시작할까요?' })).toHaveCount(0);
  await expect(page.locator('.stage')).toHaveJSProperty('inert', false);
  // 저장본이 생겼으니 새로고침해도 인트로를 다시 띄우지 않는다.
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  await expect(intro(page)).toHaveCount(0);
  await page.getByRole('button', { name: '룸꾸 소개 열기' }).click();
  await expect(intro(page)).toBeVisible();
  await expect(intro(page).getByRole('button', { name: '이어서 꾸미기' })).toBeFocused();
  await intro(page).getByRole('button', { name: '이어서 꾸미기' }).click();
  await expect(intro(page)).toHaveCount(0);
  await page.getByRole('button', { name: '파일과 설정' }).click();
  await page.getByRole('menuitem', { name: '룸꾸 소개' }).click();
  await expect(intro(page)).toBeVisible();
  await intro(page).getByRole('button', { name: '새 구조로 시작' }).click();
  await expect(page.getByRole('dialog', { name: '어떻게 시작할까요?' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('모델 설정 링크로 들어오면 인트로 없이 작업실을 연다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await expect(intro(page)).toHaveCount(0);
  await page.goto('/?model=off&intro');
  await expect(intro(page)).toBeVisible();
});

test('집 옵션을 시작 창에서 고르고 작업실에서 세트를 한 번에 넣었다 되돌린다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await dialog.getByRole('radio', { name: /^36형/ }).click();
  const home = dialog.getByRole('group', { name: '집 옵션' });
  const mine = dialog.getByRole('group', { name: '가져갈 가구' });
  await mine.getByRole('button', { name: /냉장고/ }).click();
  await home.getByRole('button', { name: /냉장고/ }).click();
  // 집 옵션 냉장고를 고르면 가져갈 냉장고는 풀린다.
  await expect(mine.getByRole('button', { name: /냉장고/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await home.getByRole('button', { name: /세탁기/ }).click();
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  await expect(dialog).toHaveCount(0);
  let items = await all(page);
  expect(
    items
      .filter((i) => i.origin === 'home')
      .map((i) => i.name)
      .sort(),
  ).toEqual(['냉장고', '세탁기']);
  const count = items.length;
  await page.evaluate(() => window.__roomggu.store.openTool('catalog'));
  const sets = page.locator('.catalog-sets').last();
  await sets.locator('summary').click();
  await expect(sets.getByRole('button')).toHaveCount(4);
  await sets.getByRole('button', { name: /^자취 기본/ }).click();
  await expect(page.locator('.thread')).toContainText('자취 기본 4개를');
  items = await all(page);
  expect(items.length).toBe(count + 4);
  expect(items.filter((i) => i.origin === 'home')).toHaveLength(2);
  // 집 옵션은 그 방의 가구 목록에서 따로 표시한다.
  await page.evaluate(() => {
    const s = window.__roomggu.app.state;
    const room = [s, ...s.otherRooms].find((r) =>
      r.items.some((i) => i.origin === 'home' && i.name === '냉장고'),
    );
    window.__roomggu.store.switchSpace(room.roomId);
    window.__roomggu.store.openTool('items');
  });
  await expect(page.locator('.rows strong', { hasText: '냉장고' }).last()).toContainText('집 옵션');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect.poll(async () => (await all(page)).length).toBe(count);
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  items = await all(page);
  expect(items.length).toBe(count);
  expect(items.filter((i) => i.origin === 'home')).toHaveLength(2);
});

test('벽과 바닥에서 집 전체 스타일을 미리 보고 적용한 뒤 한 번에 되돌린다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await dialog.getByRole('radio', { name: /^36형/ }).click();
  await dialog
    .getByRole('group', { name: '가져갈 가구' })
    .getByRole('button', { name: /소파/ })
    .click();
  await dialog
    .getByRole('group', { name: '집 옵션' })
    .getByRole('button', { name: /냉장고/ })
    .click();
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  await expect(dialog).toHaveCount(0);
  const read = () =>
    page.evaluate(() => {
      const s = window.__roomggu.app.state;
      return [s, ...s.otherRooms].map((r) => ({
        name: r.name,
        wall: r.room.wallColor,
        floor: r.room.floorColor,
        items: r.items.map((i) => [i.name, i.origin || '', i.color]),
      }));
    });
  const before = await read();
  await page.evaluate(() => window.__roomggu.store.openTool('finishes'));
  const styles = page.locator('.house-styles').last();
  await styles.locator('summary').click();
  await page.locator('.finish-preview summary').last().click();
  await expect(styles.getByRole('button')).toHaveCount(8);
  // 키보드로 고르면 미리보기 칸에 그 스타일 이름이 뜬다.
  await styles.getByRole('button', { name: /빈티지/ }).focus();
  await expect(page.locator('.corners').last()).toContainText('빈티지 미리보기');
  await page.keyboard.press('Enter');
  await expect(page.locator('.thread')).toContainText('빈티지 스타일을 집 전체에 적용했어요');
  const after = await read();
  for (const r of after) expect(r.wall).toBe('#e0cfb9');
  const bath = after.find((r) => r.name === '욕실'),
    living = after.find((r) => r.name === '거실');
  expect(bath.floor).toBe(before.find((r) => r.name === '욕실').floor);
  expect(living.floor).toBe('#93785c');
  const all = (rooms) => rooms.flatMap((r) => r.items);
  const fridge = (rooms) => all(rooms).find(([n, o]) => n === '냉장고' && o === 'home')[2];
  expect(fridge(after)).toBe(fridge(before));
  expect(all(after).find(([n]) => n === '2인 소파')[2]).not.toBe(
    all(before).find(([n]) => n === '2인 소파')[2],
  );
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect.poll(read).toEqual(before);
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  expect(await read()).toEqual(before);
});
