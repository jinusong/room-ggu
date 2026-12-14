import { expect, test } from '@playwright/test';

const read = (page) => page.evaluate(() => structuredClone(window.__roomggu.app.state));
const open = async (page, kind) => {
  const names = {
    catalog: '가구 고르기',
    finishes: '벽과 바닥',
    items: '이 방의 가구',
    spaces: '내 공간',
  };
  await page.getByRole('button', { name: '도구 열기', exact: true }).click();
  await page.getByRole('menuitem', { name: names[kind], exact: true }).click();
  return page.locator(`[data-surface="${kind}"]`).last();
};
const undo = async (page) => {
  if (page.viewportSize().width < 900) {
    await page.locator('#chat-input').fill('되돌려줘');
    await page.getByRole('button', { name: '설명 보내기', exact: true }).click();
  } else {
    await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  }
};

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [900, 720],
  [390, 844],
]) {
  test(`${width}px 가구 검색과 색 입력을 첫 화면에서 찾고 보조 도구를 펼친다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/?model=off');
    await page.waitForFunction(() => window.__roomggu?.ready());
    if (width < 900) await page.getByRole('button', { name: '대화 넓히기' }).click();
    const catalog = await open(page, 'catalog');
    await expect(catalog.getByRole('textbox', { name: '가구 검색' })).toBeInViewport({ ratio: 1 });
    await expect(catalog.locator('.catalog-card').first()).toBeInViewport({ ratio: 1 });
    await catalog.getByRole('textbox', { name: '가구 검색' }).fill('없는가구');
    await expect(catalog.getByRole('button', { name: '검색과 분류 초기화' })).toBeVisible();
    await catalog.getByRole('button', { name: '검색과 분류 초기화' }).click();
    await expect(catalog.locator('.catalog-card')).toHaveCount(93);
    await catalog.locator('.catalog-sets summary').click();
    await expect(catalog.locator('[data-set="basic"]')).toBeVisible();
    await catalog.locator('.catalog-sets summary').click();
    const finishes = await open(page, 'finishes');
    await expect(finishes.getByRole('button', { name: '벽 세이지', exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(finishes.getByRole('button', { name: '바닥 월넛', exact: true })).toBeInViewport({
      ratio: 1,
    });
    const before = await read(page);
    await finishes.getByRole('button', { name: '벽 세이지', exact: true }).click();
    expect((await read(page)).room.wallColor).toBe('#c0cbbb');
    await undo(page);
    expect((await read(page)).room.wallColor).toBe(before.room.wallColor);
    if (width < 900) await open(page, 'finishes');
    await finishes.locator('.house-styles summary').click();
    await finishes.locator('[data-style="nordic"]').click();
    expect((await read(page)).room.wallColor).toBe('#bfcbd1');
    await undo(page);
    expect(await read(page)).toEqual(before);
    await expect(page.locator('#chat-input')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  });
}

test('마우스로 가구 크기·색·회전·복제·25cm 이동과 취소를 조작한다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  let items = await open(page, 'items');
  await items.locator('[data-move-item]').filter({ hasText: '의자' }).click();
  let controls = items.getByRole('group', { name: '의자 위치 조정' });
  const chair = (state) => state.items.find((i) => i.type === 'chair');
  const before = chair(await read(page));
  await expect(controls.getByRole('button', { name: '크기', exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(
    controls.getByRole('button', { name: '오른쪽 5cm 이동', exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await controls.getByRole('button', { name: '25cm', exact: true }).click();
  await controls.getByRole('button', { name: '오른쪽 25cm 이동', exact: true }).click();
  expect(chair(await read(page)).x).toBeCloseTo(before.x + 0.25);
  await undo(page);
  expect(chair(await read(page))).toEqual(before);
  await controls.getByRole('button', { name: '90° 회전', exact: true }).click();
  expect(chair(await read(page)).angle).not.toBe(before.angle);
  await undo(page);
  await controls.getByRole('button', { name: '복제', exact: true }).click();
  expect((await read(page)).items).toHaveLength(5);
  await undo(page);
  expect((await read(page)).items).toHaveLength(4);
  await items.locator('[data-move-item]').filter({ hasText: '의자' }).click();
  await controls.getByRole('button', { name: '크기', exact: true }).click();
  const dims = page.locator('[data-surface="furniture-dims"]').last();
  await dims.getByRole('textbox', { name: '가구 가로', exact: true }).fill('50');
  await dims.getByRole('textbox', { name: '가구 가로', exact: true }).press('Enter');
  expect(chair(await read(page)).dims[0]).toBe(50);
  await undo(page);
  expect(chair(await read(page)).dims).toEqual(before.dims);
  items = await open(page, 'items');
  await items.locator('[data-move-item]').filter({ hasText: '의자' }).click();
  controls = items.getByRole('group', { name: '의자 위치 조정' });
  await controls.getByRole('button', { name: '색', exact: true }).click();
  const color = page.locator('[data-surface="furniture-color"]').last();
  await color.getByRole('button', { name: '가구 색상 테라코타' }).click();
  expect(chair(await read(page)).color).toBe('#bc8065');
  await undo(page);
  expect(chair(await read(page)).color).toBe(before.color);
  items = await open(page, 'items');
  await items.getByRole('button', { name: '가구 비우기', exact: true }).click();
  await items
    .getByRole('group', { name: '가구 비우기 확인' })
    .getByRole('button', { name: '취소', exact: true })
    .click();
  expect((await read(page)).items).toHaveLength(4);
  expect(errors).toEqual([]);
});

test('방 편집의 저장·취소가 입력을 보존하고 저장 전 보조 이동을 막는다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  const before = await read(page);
  await page.locator('#edit-space').click();
  const form = page.getByRole('form', { name: '방 편집', exact: true });
  await form.getByLabel('방 이름').fill('내 작업실');
  await form.getByLabel('가로 (m)', { exact: true }).fill('4.2');
  await expect(form.getByRole('button', { name: '선택한 방 90도 돌리기' })).toBeDisabled();
  await expect(form.getByRole('button', { name: '창문 설정', exact: true })).toBeDisabled();
  await form.getByRole('button', { name: '취소', exact: true }).click();
  expect(await read(page)).toEqual(before);
  await page.locator('#edit-space').click();
  await form.getByLabel('방 이름').fill('내 작업실');
  await form.getByLabel('가로 (m)', { exact: true }).fill('4.2');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  expect(await read(page)).toMatchObject({ name: '내 작업실', room: { w: 4.2 } });
  await undo(page);
  expect(await read(page)).toEqual(before);
});

test('공간 삭제 전에 가구 수를 확인하고 취소하거나 한 번에 복구한다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  let spaces = await open(page, 'spaces');
  await spaces.locator('.new-space').getByRole('button', { name: '화장실', exact: true }).click();
  spaces = await open(page, 'spaces');
  const before = await read(page);
  const name = before.name;
  const remove = spaces.getByRole('button', { name: `${name} 삭제`, exact: true });
  await remove.click();
  const confirm = spaces.getByRole('group', { name: `${name} 삭제 확인`, exact: true });
  await expect(confirm).toContainText(`가구 ${before.items.length}개`);
  await confirm.getByRole('button', { name: '취소', exact: true }).click();
  expect(await read(page)).toEqual(before);
  await remove.click();
  await confirm.getByRole('button', { name: '공간 삭제', exact: true }).click();
  expect((await read(page)).roomOrder).toHaveLength(1);
  await undo(page);
  expect(await read(page)).toEqual(before);
});
