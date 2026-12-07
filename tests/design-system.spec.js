import { test, expect } from '@playwright/test';

test('가이드에서 테마를 바꿔도 행동·측정·상태 색의 의미와 대비가 유지된다', async ({ page }) => {
  await page.goto('/?view=design-system');
  const guide = page.locator('.system-guide');
  const snapshots = [];
  for (const theme of ['workshop', 'guide']) {
    await page
      .getByRole('button', { name: theme === 'guide' ? '주거 안내' : '작업실', exact: true })
      .click();
    await expect(guide).toHaveAttribute('data-rg-theme', theme);
    const colors = await guide.evaluate((el) => {
      const sample = document.createElement('span');
      el.append(sample);
      const names = [
        'canvas',
        'surface',
        'text',
        'text-muted',
        'action',
        'action-text',
        'measure',
        'measure-text',
        'success',
        'success-soft',
        'warning',
        'warning-soft',
        'danger',
        'danger-soft',
        'control-border',
        'focus',
      ];
      const colors = Object.fromEntries(
        names.map((name) => {
          sample.style.color = `var(--rg-${name})`;
          return [name, getComputedStyle(sample).color];
        }),
      );
      sample.remove();
      return colors;
    });
    const luminance = (rgb) => {
      const [r, g, b] = rgb.match(/\d+(?:\.\d+)?/g).map((value) => {
        const n = Number(value) / 255;
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const [a, b, minimum] of [
      ['text', 'canvas', 4.5],
      ['text-muted', 'surface', 4.5],
      ['action-text', 'action', 4.5],
      ['measure-text', 'measure', 4.5],
      ['success', 'success-soft', 4.5],
      ['warning', 'warning-soft', 4.5],
      ['danger', 'danger-soft', 4.5],
      ['control-border', 'surface', 3],
      ['focus', 'canvas', 3],
    ]) {
      const [dark, light] = [luminance(colors[a]), luminance(colors[b])].sort((x, y) => x - y);
      expect((light + 0.05) / (dark + 0.05), `${theme} ${a}/${b}`).toBeGreaterThanOrEqual(minimum);
    }
    snapshots.push(colors);
  }
  expect(snapshots[0].canvas).not.toBe(snapshots[1].canvas);
  expect(snapshots[0].action).toBe(snapshots[1].action);
  expect(snapshots[0].measure).toBe(snapshots[1].measure);
});

test('작은 화면에서 가이드의 실제 입력 오류와 포커스를 복구한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?view=design-system');
  const field = page.getByRole('spinbutton', { name: '가구 가로', exact: true });
  await field.fill('-1');
  await field.press('Enter');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(/cm/);
  await field.fill('120');
  await field.press('Enter');
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.sg-sample-form')).toContainText('120');
  expect(
    await page.locator('.system-guide').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});

test('공고와 실제 도면이 같은 행동 토큰을 쓰고 직접 입력한 치수만 출처가 바뀐다', async ({
  page,
}) => {
  await page.goto('/?view=housing');
  const start = page.getByRole('link', { name: '내 가구로 확인하기' });
  await expect(start).toHaveClass(/rg-action/);
  await page.getByRole('button', { name: '도면 있는 공고' }).click();
  const fill = await start.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  const place = page.getByRole('button', { name: '평면도에 놓기' });
  await expect(place).toHaveCSS('background-color', fill);
  expect(await place.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
    44,
  );
  const width = page.getByRole('spinbutton', { name: '가로 (cm)', exact: true });
  const depth = page.getByRole('spinbutton', { name: '깊이 (cm)', exact: true });
  await expect(width).toHaveAccessibleDescription('기본 초안');
  await width.fill('0');
  await width.press('Tab');
  await expect(width).toHaveAttribute('aria-invalid', 'true');
  await expect(width).toHaveAccessibleDescription(/1~1500cm/);
  await width.fill('101');
  await expect(width).not.toHaveAttribute('aria-invalid', 'true');
  await expect(width).toHaveAccessibleDescription('직접 입력');
  await expect(depth).toHaveAccessibleDescription('기본 초안');
});

test('가이드에서 확인한 가구 치수는 제품 기록과 별도로 저장하고 지울 수 있다', async ({ page }) => {
  await page.goto('/?view=design-system#patterns');
  const pattern = page.locator('#patterns');
  await expect(
    page
      .getByRole('navigation', { name: '디자인 시스템 목차' })
      .getByRole('link', { name: /룸꾸 패턴/ }),
  ).toHaveAttribute('aria-current', 'location');
  await expect(pattern.getByRole('heading', { name: '룸꾸 패턴', exact: true })).toBeInViewport();
  const saved = pattern.locator('.sg-saved-result');
  await pattern.getByRole('radio', { name: '의자', exact: true }).check();
  const width = pattern.getByRole('spinbutton', { name: '의자 가로' });
  await width.fill('57.5');
  await width.press('Enter');
  const previousKeys = await page.evaluate(() => Object.keys(localStorage).sort());
  await pattern.getByRole('button', { name: '선택 저장' }).click();
  await expect(saved).toContainText('57.5 cm');
  await expect(saved.locator('[data-kind="recorded"]')).toBeVisible();
  await page.reload();
  await expect(saved).toContainText('의자');
  await expect(saved).toContainText('57.5 cm');
  await pattern.getByRole('button', { name: '예시 기록 지우기' }).click();
  await expect(saved).toContainText('아직 저장한 예시가 없어요');
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(previousKeys);
});
