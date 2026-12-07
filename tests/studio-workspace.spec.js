import { expect, test } from '@playwright/test';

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

test('공고에서 같은 축척의 두 도면을 보고 원하는 주택형을 연다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?view=housing&scope=plans');
  const small = page.getByRole('link', { name: '16A 가구 배치 시작' });
  const large = page.getByRole('link', { name: '26A 가구 배치 시작' });
  await expect(small).toBeInViewport({ ratio: 1 });
  await expect(large).toBeInViewport({ ratio: 1 });
  const geometry = (link) =>
    link
      .locator('svg[viewBox]')
      .first()
      .evaluate((svg) => ({
        viewBox: svg.getAttribute('viewBox'),
        outline: svg.querySelector('path').getAttribute('d'),
      }));
  const a = await geometry(small),
    b = await geometry(large);
  expect(a.viewBox).toBe(b.viewBox);
  expect(a.outline).not.toBe(b.outline);
  await large.press('Enter');
  await expect(page.getByRole('button', { name: '룸꾸로 불러오기 · 3D' })).toBeVisible();
});
