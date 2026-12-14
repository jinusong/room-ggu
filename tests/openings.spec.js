import { test, expect } from '@playwright/test';
import { freshState, makeItem } from '../src/data.js';
import { addSpace, switchSpace } from '../src/app/ops.js';

function fixture() {
  const state = freshState();
  Object.assign(state.room, { w: 4, d: 4 });
  state.name = '열림 점검 방';
  state.items = [
    { ...makeItem('dresser'), name: '서랍장', dims: [80, 80, 50], x: 0, z: 0 },
    { ...makeItem('chair'), name: '앞 의자', dims: [40, 80, 40], x: 0, z: 0.65 },
    { ...makeItem('wardrobe'), name: '옷장', x: -1, z: -1.5, angle: 90 },
  ];
  return state;
}
async function open(page, state, size = { width: 900, height: 720 }) {
  await page.setViewportSize(size);
  await page.addInitScript((s) => localStorage.setItem('room-ggu-v2', JSON.stringify(s)), state);
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  if (size.width < 900) {
    await page.getByRole('button', { name: '파일과 설정', exact: true }).click();
    await page.getByRole('menuitem', { name: '배치 점검', exact: true }).click();
  } else await page.getByRole('button', { name: '배치 점검', exact: true }).first().click();
  await page.getByRole('button', { name: '문·서랍', exact: true }).click();
  return page.getByRole('dialog', { name: '배치 점검', exact: true });
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 900, height: 720 },
  { width: 320, height: 640 },
]) {
  test(`문·서랍의 실제 도면 이동과 충돌 정지, 배치 보존 (${size.width}px)`, async ({ page }) => {
    const state = fixture();
    const dialog = await open(page, state, size);
    const before = await page.evaluate(() => localStorage.getItem('room-ggu-v2'));
    await expect(dialog.getByRole('status')).toContainText('앞 의자에 닿아요');
    const drawer = dialog.locator('[data-opening-pose=drawer]');
    const opened = await drawer.getAttribute('points');
    await dialog.getByRole('slider', { name: '열림 정도' }).press('Home');
    await expect(dialog.getByRole('status')).toContainText('0cm 열림');
    expect(await drawer.getAttribute('points')).not.toBe(opened);
    await dialog.getByRole('slider', { name: '열림 정도' }).press('End');
    await expect(dialog.getByRole('status')).toContainText('에서 멈췄어요');
    expect(await drawer.getAttribute('points')).toBe(opened);
    await dialog
      .getByRole('combobox', { name: '열어 볼 대상' })
      .selectOption({ label: '옷장 · 수납 문' });
    await expect(dialog.locator('[data-opening-pose=door]')).toHaveCount(1);
    await dialog.getByText('열림 가정과 계산 범위', { exact: true }).click();
    const leaf = dialog.locator('[data-opening-pose=door]');
    const left = await leaf.getAttribute('y1');
    await dialog.getByRole('combobox', { name: '경첩 위치' }).selectOption('right');
    expect(await leaf.getAttribute('y1')).not.toBe(left);
    await expect(dialog).toContainText('4mm 이하 간격');
    await expect(dialog).toContainText('배치에는 저장하지 않아요');
    expect(await page.evaluate(() => localStorage.getItem('room-ggu-v2'))).toBe(before);
    const box = await dialog.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await dialog.getByRole('button', { name: '배치 점검 닫기' }).click();
    await expect(dialog).toHaveCount(0);
  });
}

test('다른 공간의 문, 방향 가정, 빈 공간도 같은 점검 창에서 확인한다', async ({ page }) => {
  const state = fixture(),
    first = state.roomId;
  addSpace(state, 'bathroom', 'right');
  const second = state.roomId;
  state.name = '욕실';
  addSpace(state, 'bedroom', 'front');
  const third = state.roomId;
  state.floorplan.positions[third] = { x: 12, z: 12 };
  state.floorplan.doors = [{ rooms: [second, third], closed: true }];
  state.name = '빈 침실';
  switchSpace(state, first);
  const dialog = await open(page, state);
  const selector = dialog.getByRole('combobox', { name: '열어 볼 대상' });
  await selector.selectOption({ label: '욕실 쪽 문 · 방문' });
  await dialog.getByText('열림 가정과 계산 범위', { exact: true }).click();
  const leaf = dialog.locator('[data-opening-pose=door]');
  const x = await leaf.getAttribute('x2');
  await dialog.getByRole('checkbox', { name: '반대 방향으로 열기 가정' }).check();
  expect(await leaf.getAttribute('x2')).not.toBe(x);
  await dialog.getByRole('combobox', { name: '점검할 공간' }).selectOption(third);
  await expect(dialog).toContainText('열어 볼 문이나 수납 가구가 없어요');
});
