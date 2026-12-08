import { test, expect } from '@playwright/test';

const url = (id) => '/?view=design-system#pattern-' + id;
const demo = (page, name) => page.getByRole('region', { name, exact: true });

test('단계의 이전 답변을 보존한다', async ({ page }) => {
  await page.goto(url('steps'));
  const steps = demo(page, '단계 이동');
  await expect(steps.getByRole('button', { name: /3완료|3 완료/ })).toBeDisabled();
  await steps.getByRole('radio', { name: '책상' }).check();
  await steps.getByRole('button', { name: '다음' }).click();
  await expect(steps.getByRole('heading', { name: '책상 선택을 확인하세요' })).toBeFocused();
  await steps.getByRole('button', { name: /가구 선택/ }).click();
  await expect(steps.getByRole('radio', { name: '책상' })).toBeChecked();
});

test('컴포넌트 카탈로그에서 진행률과 상세 창을 조작한다', async ({ page }) => {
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
});
