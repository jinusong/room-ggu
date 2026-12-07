import { test, expect } from '@playwright/test';

async function open(page, editor = false) {
  if (editor) {
    await page.goto('/?editor=free&model=off');
    await page.waitForFunction(() => window.__roomggu?.ready());
    await page.evaluate(() => window.__roomggu.store.setSheet('full'));
    await page.getByRole('button', { name: '도구 열기', exact: true }).click();
    await page.getByRole('menuitem', { name: '행복주택 자가진단', exact: true }).click();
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
  const youth = tool.getByRole('radio', { name: '청년 계층', exact: true });
  if (await youth.count()) await youth.check();
  else await tool.getByRole('combobox', { name: /확인할 신청 계층/ }).selectOption('youth');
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
      await page.screenshot({ path: `/tmp/room-ggu-simple-result-${width}.png`, fullPage: true });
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
    await expect(tool.getByRole('radio', { checked: true })).toHaveCount(0);
    await tool.getByRole('button', { name: '다음', exact: true }).click();
    await expect(tool.locator('[name=assets]')).toHaveValue('');
    expect(errors).toEqual([]);
  });
}

test('빈 답변은 추가 확인이며 새로고침 후 개인정보를 복원하지 않는다', async ({ page }) => {
  const tool = await open(page);
  await tool.getByRole('radio', { name: '대학생 계층', exact: true }).check();
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(tool.locator('.housing-verdict')).toContainText('추가 확인 필요');
  await expect(tool.locator('.housing-ranks')).toHaveCount(0);
  await page.reload();
  await expect(tool.getByRole('radio', { checked: true })).toHaveCount(0);
});

test('신청 계층은 두 선택지를 바로 보여 주며 키보드 선택·해제와 답변 수정 초점을 유지한다', async ({
  page,
}) => {
  const tool = await open(page);
  const category = tool.getByRole('group', { name: '확인할 신청 계층', exact: true });
  const student = category.getByRole('radio', { name: '대학생 계층', exact: true });
  const youth = category.getByRole('radio', { name: '청년 계층', exact: true });
  await expect(student).toBeVisible();
  await expect(youth).toBeVisible();
  await student.focus();
  await student.press('Space');
  await expect(student).toBeChecked();
  await student.press('ArrowRight');
  await expect(youth).toBeChecked();
  await expect(youth).toBeFocused();
  await category.getByRole('button', { name: '선택 해제', exact: true }).click();
  await expect(category.getByRole('radio', { checked: true })).toHaveCount(0);
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기', exact: true }).click();
  await tool.getByRole('button', { name: '신청 계층 답변 수정', exact: true }).click();
  await expect(student).toBeFocused();
});

test('준비 체크리스트는 유형에 맞게 바뀌고 체크 완료가 자격 판정을 바꾸지 않는다', async ({
  page,
}) => {
  const tool = await open(page);
  await profile(tool);
  await finance(tool);
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  const preparation = tool.locator('.housing-preparation');
  await expect(
    preparation.getByText('청약저축 가입 증명 시점 확인', { exact: true }),
  ).toBeVisible();
  const boxes = preparation.getByRole('checkbox');
  const count = await boxes.count();
  await boxes.first().focus();
  await page.keyboard.press('Space');
  await expect(boxes.first()).toBeChecked();
  for (let i = 1; i < count; i++) await boxes.nth(i).check();
  await expect(preparation.getByRole('status')).toHaveText(`${count} / ${count} 확인`);
  await expect(
    preparation.getByText(/체크 완료는 신청 자격이나 서류 심사 완료를 뜻하지 않아요/),
  ).toBeVisible();
  await expect(tool.locator('.housing-verdict')).toContainText('입력한 기본 항목은 충족해요');
  await boxes.first().uncheck();
  await expect(preparation.getByRole('status')).toHaveText(`${count - 1} / ${count} 확인`);
  await tool.getByRole('button', { name: '1 기본 조건' }).click();
  await tool.getByRole('radio', { name: '대학생 계층', exact: true }).check();
  await tool.locator('[name=studentStatus]').selectOption('jobseeker');
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(
    preparation.getByText('취업준비생 상세 조건과 증빙 확인', { exact: true }),
  ).toBeVisible();
  await expect(preparation.getByText('청약저축 가입 증명 시점 확인', { exact: true })).toHaveCount(
    0,
  );
  await expect(preparation.locator('input:checked')).not.toHaveCount(0);
  await expect(tool.locator('.housing-verdict')).toContainText('추가 확인 필요');
  await tool.getByRole('button', { name: '답변 지우고 다시 시작' }).click();
  await tool.getByRole('button', { name: '다음', exact: true }).click();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  await expect(preparation.getByText('신청할 계층부터 확인', { exact: true })).toBeVisible();
  await preparation.getByRole('button', { name: '체크 기록 지우기' }).click();
  await expect(preparation.locator('input:checked')).toHaveCount(0);
});

test('미충족 근거에서 답변으로 돌아가고 공고·지원 도면은 개인정보 없이 연결한다', async ({
  page,
}) => {
  const tool = await open(page);
  await profile(tool);
  await finance(tool);
  await tool.locator('[name=income]').fill('9999');
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  const focus = tool.getByRole('region', { name: '결과 해석과 먼저 확인할 항목' });
  await expect(focus.getByRole('button').first()).toContainText('월평균 소득');
  await focus.getByRole('button', { name: /월평균 소득/ }).click();
  await expect(tool.locator('[name=income]')).toBeFocused();
  await tool.getByRole('button', { name: '기본 결과 보기' }).click();
  const next = tool.getByRole('region', { name: '공고와 가구 배치로 이어가기' });
  await expect(next.getByRole('link', { name: '공고 찾아보기' })).toHaveAttribute(
    'href',
    '?view=housing',
  );
  await next.getByText('지원 도면에서 가구 배치 체험하기', { exact: true }).click();
  await expect(next.getByText(/접수 종료된 공고의 지원 도면/)).toBeVisible();
  await next.getByRole('link', { name: '16A · 16.98㎡ 가구 놓기' }).click();
  await expect(page.locator('.hp-board')).toBeVisible();
  expect(page.url()).toContain('type=16A');
  expect(page.url()).not.toMatch(/9999|income|birthDate/);
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toMatch(/9999|3456\.789|2001-08-28/);
});

test('신청 계층을 바꾸면 다른 평가 범위의 금액을 재사용하지 않는다', async ({ page }) => {
  const tool = await open(page);
  await profile(tool);
  await finance(tool);
  await tool.getByRole('button', { name: '1 기본 조건' }).click();
  await tool.getByRole('radio', { name: '대학생 계층', exact: true }).check();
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
