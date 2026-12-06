import { test, expect } from '@playwright/test';

const url = (id) => '/?view=design-system#pattern-' + id;
const demo = (page, name) => page.getByRole('region', { name, exact: true });

test('검색 조건은 따로 풀고 예시를 오가도 입력과 주소가 맞는다', async ({ page }) => {
  await page.goto(url('search'));
  const pane = demo(page, '공고 찾기'),
    query = pane.getByRole('searchbox');
  await query.fill('서울');
  await pane.getByRole('button', { name: '도면 있는 공고' }).click();
  await expect(pane).toContainText('검색 결과가 없어요.');
  await pane.getByRole('button', { name: '전체 공고 보기' }).click();
  await expect(query).toHaveValue('서울');
  await expect(pane.getByRole('button', { name: '전체 공고', exact: true })).toBeFocused();
  await page
    .getByRole('navigation', { name: '사용 패턴' })
    .getByRole('link', { name: '치수 기록' })
    .click();
  await expect(page).toHaveURL(/#pattern-measure$/);
  await page.goBack();
  await expect(pane).toBeVisible();
  await expect(query).toHaveValue('서울');
});

test('단계의 이전 답변을 보존하고 결과 행에서 필요한 답변으로 이동한다', async ({ page }) => {
  await page.goto(url('steps'));
  const steps = demo(page, '단계 이동');
  await expect(steps.getByRole('button', { name: /3완료|3 완료/ })).toBeDisabled();
  await steps.getByRole('radio', { name: '책상' }).check();
  await steps.getByRole('button', { name: '다음' }).click();
  await expect(steps.getByRole('heading', { name: '책상 선택을 확인하세요' })).toBeFocused();
  await steps.getByRole('button', { name: /가구 선택/ }).click();
  await expect(steps.getByRole('radio', { name: '책상' })).toBeChecked();
  await page
    .getByRole('navigation', { name: '사용 패턴' })
    .getByRole('link', { name: '결과에서 수정' })
    .click();
  const review = demo(page, '결과에서 수정');
  await review.getByRole('button', { name: '확인할 항목 1개' }).click();
  await review.getByRole('button', { name: '신청 계층 답변 수정' }).click();
  await expect(review.getByRole('combobox')).toBeFocused();
  await review.getByRole('combobox').selectOption({ label: '청년' });
  await review.getByRole('button', { name: '수정한 답변 적용' }).click();
  await expect(review).toContainText('청년');
  await expect(review.getByRole('heading', { name: '답변 확인 예시' })).toBeFocused();
  await review.getByRole('button', { name: '확인할 항목 0개' }).click();
  await expect(review).toContainText('확인할 항목이 없어요.');
});

test('남은 항목을 키보드로 모두 체크하고 원래 목록에서 되돌린다', async ({ page }) => {
  await page.goto(url('checklist'));
  const pane = demo(page, '남은 준비 확인');
  const start = await page.evaluate(() => Object.entries(localStorage));
  const checks = pane.getByRole('checkbox'),
    total = await checks.count();
  await pane.getByRole('button', { name: '남은 항목만' }).click();
  await checks.first().focus();
  for (let i = 0; i < total; i++) {
    await expect(checks.first()).toBeFocused();
    await page.keyboard.press('Space');
    await expect(checks).toHaveCount(total - i - 1);
  }
  await expect(pane.getByRole('button', { name: '모두 보기' })).toBeFocused();
  await expect(pane.getByRole('progressbar')).toHaveAttribute('value', String(total));
  await expect(pane).toContainText('남은 준비 항목이 없어요.');
  await pane.getByRole('button', { name: '모두 보기' }).click();
  await checks.first().uncheck();
  await expect(pane.getByRole('progressbar')).toHaveAttribute('value', String(total - 1));
  expect(await page.evaluate(() => Object.entries(localStorage))).toEqual(start);
});

test('작은 화면에서 비교표의 도면으로 가고 상세 시트를 키보드로 닫는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?view=housing');
  await page.getByRole('button', { name: '도면 있는 공고' }).click();
  await page.locator('.rg-disclosure summary').click();
  const table = page.getByRole('table', { name: '주택형별 도면 비교' });
  await expect(table).toContainText('26.89 m²');
  await table.getByRole('link', { name: '26A 배치 화면 열기' }).click();
  await expect(page.getByRole('heading', { name: '26A 평면도' })).toBeVisible();
  const trigger = page.getByRole('button', { name: '도면 정보' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '도면 정보' });
  await expect(dialog).toContainText('26.89 m²');
  await expect(dialog.getByRole('link', { name: 'LH 원본 평면도' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('제품의 결과 범위와 준비 목록은 각각 독립적으로 좁혀진다', async ({ page }) => {
  await page.goto('/?tool=housing');
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.getByRole('button', { name: '기본 결과 보기' }).click();
  await page
    .getByRole('group', { name: '항목별 결과 범위' })
    .getByRole('button', { name: /확인할 항목/ })
    .click();
  await expect(page.locator('.rg-review-list [data-tone=success]')).toHaveCount(0);
  await page
    .getByRole('group', { name: '준비 체크리스트 범위' })
    .getByRole('button', { name: '남은 항목만' })
    .click();
  const meter = page.getByRole('progressbar', { name: '준비 항목 확인 진행' });
  await page.locator('.rg-prep-items input').first().press('Space');
  await expect(meter).toHaveAttribute('value', '1');
  await page.getByRole('button', { name: '신청 계층 답변 수정' }).click();
  await expect(page.getByRole('radio', { name: '대학생 계층' })).toBeFocused();
});

test('컴포넌트 카탈로그에서 진행률과 상세 창을 조작하고 해당 제품 패턴을 연다', async ({
  page,
}) => {
  await page.goto('/?view=design-system#components');
  const catalogue = page.getByRole('region', { name: '작업용 컴포넌트' });
  await catalogue.getByRole('button', { name: '확인과 진행' }).click();
  await catalogue.getByRole('checkbox', { name: '책상 치수 확인' }).check();
  await expect(catalogue.getByRole('progressbar')).toHaveAttribute('value', '1');
  await catalogue.getByRole('button', { name: '비교와 상세' }).click();
  const trigger = catalogue.getByRole('button', { name: '메모 상세 열기' });
  await trigger.click();
  await expect(page.getByRole('dialog')).toContainText('120 cm');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await catalogue
    .getByRole('article')
    .filter({ has: page.getByRole('button', { name: '메모 상세 열기' }) })
    .getByRole('link', { name: '제품 패턴 보기' })
    .click();
  await expect(demo(page, '도면 정보 열기')).toBeVisible();
});
