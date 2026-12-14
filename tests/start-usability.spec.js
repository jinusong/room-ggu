import { test, expect } from '@playwright/test';

const openStart = async (page) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  return page.getByRole('dialog', { name: '어떻게 시작할까요?' });
};

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [900, 720],
])
  test(`${width}px 소개에서 시작 단추와 실제 화면 세 장을 함께 본다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/?model=off&intro');
    const intro = page.locator('.intro');
    await expect(intro).toBeVisible();
    await expect(intro.getByRole('button', { name: '새 구조로 시작' })).toBeInViewport({
      ratio: 1,
    });
    const shots = intro.getByRole('img');
    await expect(shots).toHaveCount(3);
    for (const img of await shots.all()) {
      // WebKit은 둥근 테두리 안의 소수점 높이를 반올림한다. 실제 화면 경계도 따로 확인한다.
      await expect(img).toBeInViewport({ ratio: 0.99 });
      const box = await img.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(await img.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
    }
    expect(await intro.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  });

for (const width of [900, 390])
  test(`${width}px 마우스로 치수 입력란에 바로 가고 잘못 쓴 값을 복구한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 900 ? 720 : 844 });
    const dialog = await openStart(page);
    await dialog.locator('.start-source summary').click();
    await expect(dialog.locator('.start-source')).toContainText('2026년 12월 LH');
    await dialog.locator('.start-source summary').click();
    const mine = dialog.getByRole('group', { name: '가져갈 가구' });
    await mine.getByRole('button', { name: /^책상/ }).click();
    await dialog.getByRole('button', { name: '치수 입력', exact: true }).click();
    const input = dialog.getByLabel('책상 가로');
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport({ ratio: 1 });
    await input.fill('');
    await dialog.getByLabel('책상 깊이').click();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByRole('button', { name: '이 구조로 시작' })).toBeDisabled();
    await dialog.getByRole('button', { name: '책상 기본 치수로 되돌리기' }).click();
    await expect(input).toHaveValue('120');
    await expect(dialog.getByRole('button', { name: '이 구조로 시작' })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  });

test('주택형과 방 개수의 표준 라디오 키보드 경로와 소개 초점 복귀를 지킨다', async ({ page }) => {
  const dialog = await openStart(page);
  await page.keyboard.press('Tab');
  const selected = dialog.getByRole('radio', { name: /^16형/ });
  await expect(selected).toBeFocused();
  await selected.press('ArrowRight');
  await expect(dialog.getByRole('radio', { name: /^21형/ })).toBeFocused();
  await expect(dialog.getByRole('radio', { name: /^21형/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('End');
  await expect(dialog.getByRole('radio', { name: /^44형/ })).toBeFocused();
  await dialog.getByRole('tab', { name: '방 개수로 만들기' }).click();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('radio', { name: /^원룸/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(dialog.getByRole('radio', { name: /^방 1개/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }),
  ).toBeFocused();
  const logo = page.getByRole('button', { name: '룸꾸 소개 열기' });
  await logo.click();
  await page.getByRole('button', { name: '이어서 꾸미기' }).click();
  await expect(logo).toBeFocused();
});

test('새 구조 창이 열리자마자 Esc를 눌러도 한 번에 닫히고 초점이 돌아온다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  const trigger = page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' });
  await trigger.evaluate(
    (button) =>
      new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          if (!document.querySelector('.start-dialog')) return;
          observer.disconnect();
          document.activeElement.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
          );
          resolve();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        button.click();
      }),
  );
  await expect(page.locator('.start-dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('사진 글자 읽기를 건너뛰면 늦은 인식 결과가 직접 입력한 치수를 덮지 않는다', async ({
  page,
  context,
}) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  const ocrRequest = /cdn\.jsdelivr\.net.*tesseract|tessdata/;
  await context.route(ocrRequest, async (route) => {
    await held;
    await route.abort();
  });
  const dialog = await openStart(page);
  await dialog.getByRole('tab', { name: '평면도 사진' }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 800;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 600, 800);
    g.fillStyle = '#141414';
    for (const [x, y, w, h] of [
      [50, 50, 500, 14],
      [50, 736, 500, 14],
      [50, 50, 14, 700],
      [536, 50, 14, 700],
      [50, 300, 70, 14],
      [200, 300, 350, 14],
      [280, 50, 14, 100],
      [280, 210, 14, 90],
    ])
      g.fillRect(x, y, w, h);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'plan.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  const width = dialog.getByLabel('도면의 전체 가로 (cm)');
  await expect(dialog.getByRole('combobox', { name: '1번 공간 이름' })).toBeDisabled();
  await expect(width).toBeDisabled();
  await dialog.getByRole('tab', { name: '방 개수로 만들기' }).click();
  await dialog.getByRole('tab', { name: '평면도 사진' }).click();
  await dialog.getByRole('button', { name: '글자 읽기 건너뛰기' }).click();
  await expect(width).toBeEnabled();
  await width.fill('500');
  await dialog.getByRole('combobox', { name: '1번 공간 이름' }).selectOption('욕실');
  const failed = page.waitForEvent('requestfailed', (request) => ocrRequest.test(request.url()));
  release();
  await failed;
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await expect(width).toHaveValue('500');
  await expect(dialog.getByRole('combobox', { name: '1번 공간 이름' })).toHaveValue('욕실');
  await expect(
    dialog.getByText('글자 읽기를 건너뛰었어요. 방 이름과 전체 가로를 확인하세요.'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: '이 구조로 시작' })).toBeEnabled();
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  await expect(dialog).toHaveCount(0);
});
