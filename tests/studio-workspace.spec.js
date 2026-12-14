import { expect, test } from '@playwright/test';

test('새 배치의 가구를 바로 보여 주고 기록과 상담은 필요할 때 연다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/?model=off');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('button', { name: '1인칭으로 걷기' })).toBeInViewport();
  await banner.getByRole('button', { name: '새 구조로 시작' }).click();
  await page
    .getByRole('group', { name: '가져갈 가구' })
    .getByRole('button', { name: /^책상/ })
    .click();
  await button('이 구조로 시작').click();
  const desk = page.getByRole('region', { name: '내 방 작업대' });
  const deskItem = desk.getByRole('button', { name: '책상 위치 조정' });
  await expect(deskItem).toBeInViewport();
  await expect(page.locator('.composer-context')).toBeHidden();
  await expect(page.locator('#chat-input')).toBeInViewport();
  await button('기록 보기').press('Enter');
  await expect(page.getByRole('log')).toContainText('16형');
  await button('작업대').click();
  await expect(deskItem).toBeInViewport();
  await page.locator('#chat-input').fill('책상 가로 115cm로 바꿔 줘');
  await page.locator('#chat-input').press('Enter');
  await expect(page.getByRole('log')).toContainText('책상 가로 115cm');
  await expect(page.locator('.composer-context')).toBeVisible();
  await expect(page.locator('.composer-catalog')).toBeVisible();
});

test('작업실의 격자와 5cm 설정은 파일 메뉴에서 키보드로 바꾸고 다시 열어도 유지된다', async ({
  page,
}) => {
  await page.goto('/?model=off');
  const menu = page.getByRole('button', { name: '파일과 설정' });
  await expect(page.locator('#grid, #snap')).toHaveCount(0);
  await menu.press('Enter');
  const grid = page.getByRole('menuitemcheckbox', { name: '격자 표시' });
  const snap = page.getByRole('menuitemcheckbox', { name: '5cm 단위로 움직이기' });
  await grid.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(snap).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await page.reload();
  await menu.click();
  for (const item of [grid, snap]) await expect(item).toHaveAttribute('aria-checked', 'false');
});

for (const width of [320, 1440]) {
  test(`작업실에서 가구를 고르고 작업대와 상담을 오간다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
    await page.goto('/?model=off');
    const banner = page.getByRole('banner');
    const view = banner.getByRole('button', { name: '3D', exact: true });
    await expect(view).toBeInViewport();
    await view.click();
    await expect(page.locator('#viewport-3d canvas')).toBeVisible();
    await banner.getByRole('button', { name: '2D', exact: true }).click();
    if (width === 320) await page.getByRole('button', { name: '대화 넓히기' }).press('Enter');
    const desk = page.getByRole('region', { name: '내 방 작업대' });
    await desk.getByRole('button', { name: '책상 위치 조정' }).press('Enter');
    const selected = page.locator('[data-move-item][aria-pressed="true"]');
    await expect(selected).toBeFocused();
    await expect(selected).toBeInViewport({ ratio: 1 });
    const position = page.getByRole('group', { name: '책상 위치 조정' }).getByRole('status');
    const before = await position.textContent();
    await selected.press('ArrowLeft');
    await expect(position).not.toHaveText(before);
    const after = await position.textContent();
    await page.getByRole('button', { name: '작업대', exact: true }).click();
    await expect(desk.getByRole('heading', { name: '햇살이 드는 작은 방' })).toBeVisible();
    await page.getByRole('button', { name: '상담 보기', exact: true }).click();
    await expect(position).toHaveText(after);
    await page.reload();
    await page.locator('[data-move-item]').filter({ hasText: '책상' }).press('Enter');
    await expect(position).toHaveText(after);
  });
}
