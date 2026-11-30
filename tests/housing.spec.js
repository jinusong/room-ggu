import { test, expect } from '@playwright/test';

async function open(page) {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => window.__roomggu.store.setSheet('full'));
  await page.getByRole('button', { name: '행복주택 자가진단 열기' }).click();
  return page.locator('[data-surface="housing"]').last();
}

for (const width of [1440, 1024, 900, 390, 320]) {
  test(`자가진단 ${width}px에서 질문·결과·수정·초기화를 끝까지 사용한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width < 400 ? 844 : 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const tool = await open(page);
    if (width === 1440) await page.screenshot({ path: '/tmp/room-ggu-housing-start.png' });
    await tool.locator('[name=category]').selectOption('youth');
    await tool.locator('[name=birthDate]').fill('2001-08-28');
    await tool.locator('[name=married]').selectOption('no');
    await tool.locator('[name=ownsHome]').selectOption('no');
    await tool.getByRole('button', { name: '다음', exact: true }).click();
    await tool.locator('[name=residence]').selectOption('서울특별시');
    await tool.locator('[name=residenceDistrict]').selectOption('마포구');
    await tool.locator('[name=activity]').selectOption('none');
    await tool.locator('[name=targetDistrict]').selectOption('강남구');
    await tool.getByRole('button', { name: '다음', exact: true }).click();
    await tool.locator('[name=scopeConfirmed]').selectOption('yes');
    await tool.locator('[name=householdSize]').selectOption('1');
    await tool.locator('[name=income]').fill('250');
    await tool.locator('[name=assets]').fill('3456.789');
    await tool.locator('[name=car]').selectOption('no');
    await tool.locator('[name=subscription]').selectOption('yes');
    await tool.locator('[name=children]').selectOption('no');
    await tool.getByRole('button', { name: '진단 결과 보기' }).click();
    await expect(tool.getByText('입력한 기본 항목은 충족해요')).toBeVisible();
    if (width === 1440 || width === 390)
      await page.screenshot({ path: `/tmp/room-ggu-housing-result-${width}.png` });
    await expect(tool.locator('.housing-ranks section').nth(0).locator('strong')).toHaveText(
      '1순위',
    );
    await expect(tool.locator('.housing-ranks section').nth(1).locator('strong')).toHaveText(
      '2순위',
    );
    expect(
      await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
    ).not.toContain('3456.789');
    expect(await tool.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(page.locator('#chat-input')).toBeVisible();
    await tool.getByRole('button', { name: '답변 수정', exact: true }).click();
    await tool.locator('[name=income]').fill('9999');
    await tool.getByRole('button', { name: '진단 결과 보기' }).click();
    await expect(tool.locator('.housing-verdict')).toContainText('미충족 항목 있음');
    await tool.getByRole('button', { name: '답변 지우고 다시 시작' }).click();
    await expect(tool.locator('[name=category]')).toHaveValue('');
    await tool.getByRole('button', { name: '다음', exact: true }).click();
    await tool.getByRole('button', { name: '다음', exact: true }).click();
    await expect(tool.locator('[name=assets]')).toHaveValue('');
    expect(errors).toEqual([]);
  });
}

test('빈 답변은 확인 필요이며 새로고침 후 개인정보가 복원되지 않는다', async ({ page }) => {
  const tool = await open(page);
  await tool.locator('[name=category]').selectOption('student');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '진단 결과 보기' }).click();
  await expect(tool.locator('.housing-verdict')).toContainText('추가 확인 필요');
  await expect(tool.locator('.housing-ranks section').first().locator('strong')).toHaveText(
    '확인 필요',
  );
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => window.__roomggu.store.openTool('housing'));
  await expect(
    page.locator('[data-surface="housing"]').last().locator('[name=category]'),
  ).toHaveValue('');
});

test('신청 계층을 바꾸면 다른 평가 범위의 금액을 재사용하지 않는다', async ({ page }) => {
  const tool = await open(page);
  await tool.locator('[name=category]').selectOption('youth');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.locator('[name=scopeConfirmed]').selectOption('yes');
  await tool.locator('[name=income]').fill('250');
  await tool.getByRole('button', { name: '1 기본 조건' }).click();
  await tool.locator('[name=category]').selectOption('student');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await expect(tool.locator('[name=scopeConfirmed]')).toHaveValue('');
  await expect(tool.locator('[name=income]')).toHaveValue('');
});
