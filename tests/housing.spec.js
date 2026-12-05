import { test, expect } from '@playwright/test';

async function open(page, editor = false) {
  if (editor) {
    await page.goto('/?editor=free&model=off');
    await page.waitForFunction(() => window.__roomggu?.ready());
    await page.evaluate(() => window.__roomggu.store.setSheet('full'));
    await page.getByRole('button', { name: '행복주택 자가진단 열기' }).click();
    return page.locator('[data-surface="housing"]').last();
  }
  await page.goto('/?tool=housing');
  await expect(
    page.getByRole('heading', { name: '행복주택 간편 자가진단', exact: true }),
  ).toBeVisible();
  return page.locator('.housing-check');
}
async function profile(tool) {
  await tool.locator('[name=referenceDate]').fill('2026-12-05');
  await tool.locator('[name=category]').selectOption('youth');
  await tool.locator('[name=birthDate]').fill('2001-08-28');
  await tool.locator('[name=married]').selectOption('no');
  await tool.locator('[name=ownsHome]').selectOption('no');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
}
async function finance(tool) {
  await tool.locator('[name=scopeConfirmed]').selectOption('yes');
  await tool.locator('[name=householdSize]').selectOption('1');
  await tool.locator('[name=income]').fill('250');
  await tool.locator('[name=assets]').fill('3456.789');
  await tool.locator('[name=car]').selectOption('no');
  await tool.locator('[name=subscription]').selectOption('yes');
  await tool.locator('[name=children]').selectOption('no');
}
for (const width of [1440, 1024, 900, 390, 320]) {
  test(`공고·지역 입력 없이 ${width}px에서 기본 결과와 선택적 지역 비교를 사용한다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width < 400 ? 844 : 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const tool = await open(page);
    await expect(tool.locator('[name=notice]')).toHaveCount(0);
    await profile(tool);
    await finance(tool);
    await expect(tool.getByText('2,500,000원으로 비교해요.')).toBeVisible();
    await tool.getByRole('button', { name: '기본 결과 보기' }).click();
    await expect(tool.getByText('입력한 기본 항목은 충족해요')).toBeVisible();
    await expect(tool.locator('.housing-ranks')).toHaveCount(0);
    await expect(tool.locator('.housing-result-basis')).toContainText('2026-12-05');
    if (width === 1440 || width === 390)
      await page.screenshot({ path: `/tmp/room-ggu-simple-result-${width}.png` });
    await tool.getByRole('button', { name: 'SH 지역 순위도 비교해 보기' }).click();
    await tool.locator('[name=residence]').selectOption('서울특별시');
    await tool.locator('[name=residenceDistrict]').selectOption('마포구');
    await tool.locator('[name=activity]').selectOption('none');
    await tool.locator('[name=targetDistrict]').selectOption('강남구');
    await tool.getByRole('button', { name: '진단 결과 보기' }).click();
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
    await tool.getByRole('button', { name: '답변 수정', exact: true }).click();
    await tool.locator('[name=income]').fill('9999');
    await tool.getByRole('button', { name: '기본 결과 보기' }).click();
    await expect(tool.locator('.housing-verdict')).toContainText('미충족 항목 있음');
    await tool.getByRole('button', { name: '월평균 소득 답변 수정' }).click();
    await expect(tool.locator('[name=income]')).toBeFocused();
    await tool.getByRole('button', { name: '기본 결과 보기' }).click();
    await tool.getByRole('button', { name: '답변 지우고 다시 시작' }).click();
    await expect(tool.locator('[name=category]')).toHaveValue('');
    await tool.getByRole('button', { name: '다음', exact: true }).click();
    await expect(tool.locator('[name=assets]')).toHaveValue('');
    expect(errors).toEqual([]);
  });
}

test('빈 답변은 추가 확인이며 새로고침 후 개인정보를 복원하지 않는다', async ({ page }) => {
  const tool = await open(page);
  await tool.locator('[name=category]').selectOption('student');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(tool.locator('.housing-verdict')).toContainText('추가 확인 필요');
  await expect(tool.locator('.housing-ranks')).toHaveCount(0);
  await page.reload();
  await expect(tool.locator('[name=category]')).toHaveValue('');
});

test('신청 계층을 바꾸면 다른 평가 범위의 금액을 재사용하지 않는다', async ({ page }) => {
  const tool = await open(page);
  await profile(tool);
  await finance(tool);
  await tool.getByRole('button', { name: '1 기본 조건' }).click();
  await tool.locator('[name=category]').selectOption('student');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await expect(tool.locator('[name=scopeConfirmed]')).toHaveValue('');
  await expect(tool.locator('[name=income]')).toHaveValue('');
});

test('소득 오류는 입력을 마친 뒤 표시하고 고치면 바로 지운다', async ({ page }) => {
  const tool = await open(page);
  await profile(tool);
  const input = tool.locator('[name=income]');
  await input.fill('-5');
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  await input.press('Tab');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await input.fill('250');
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  await expect(tool.getByText('2,500,000원으로 비교해요.')).toBeVisible();
});

test('기준일의 생일 경계와 지원하지 않는 연도를 구분한다', async ({ page }) => {
  const tool = await open(page);
  await profile(tool);
  await finance(tool);
  await tool.getByRole('button', { name: '1 기본 조건' }).click();
  await tool.locator('[name=birthDate]').fill('2007-10-01');
  await tool.locator('[name=referenceDate]').fill('2026-09-30');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(tool.getByText(/만 18세로 일반 청년 연령 밖/)).toBeVisible();
  await tool.getByRole('button', { name: '청년 연령 답변 수정' }).click();
  await tool.locator('[name=referenceDate]').fill('2026-10-01');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(tool.getByText('선택한 기준일 기준 만 19세예요.')).toBeVisible();
  await tool.getByRole('button', { name: '1 기본 조건' }).click();
  await tool.locator('[name=referenceDate]').fill('2027-01-01');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(tool.locator('.housing-verdict')).toContainText('추가 확인 필요');
  await expect(tool.getByText(/2026년 기본 기준만 준비/)).toBeVisible();
});

for (const width of [1440, 320])
  test(`자유 편집기 ${width}px에서도 간편 진단과 입력창을 함께 사용한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
    const tool = await open(page, true);
    await profile(tool);
    await finance(tool);
    await tool.getByRole('button', { name: '기본 결과 보기' }).click();
    await expect(tool.getByText('입력한 기본 항목은 충족해요')).toBeVisible();
    await expect(page.locator('#chat-input')).toBeInViewport();
  });
