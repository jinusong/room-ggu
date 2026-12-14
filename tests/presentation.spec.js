import { test, expect } from '@playwright/test';

test('인쇄용 대본에만 여섯 화면을 넣고 선택한 참고 장면은 유지한다', async ({ page }) => {
  await page.goto('/presentation/index.html');
  const shots = page.locator('.paper-shot img');
  await page.locator('label[for="block"]').click();
  await expect(page.locator('figure:visible')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#script .end')).toBeVisible();
  await expect(page.locator('figure:visible')).toHaveCount(6);
  await expect(shots).toHaveCount(6);
  await shots.evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
  await expect(page.locator('.walk-through .paper-shot')).toHaveCount(3);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('figure:visible')).toContainText('9cm가 부족합니다');
});

test('발표 노트에서 A 저장 후 B를 열면 같은 체형으로 두 배치를 비교한다', async ({ page }) => {
  await page.goto('/presentation/index.html');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('쓰던 책상');
  for (const side of ['A', 'B']) {
    const opened = page.waitForEvent('popup');
    await page.getByRole('link', { name: new RegExp('^' + side + ' 열기') }).click();
    const app = await opened;
    const press = (name) => app.getByRole('button', { name, exact: true }).click();
    await press('이 배치 열기');
    await press('배치 점검');
    await expect(app.locator('.gap-result')).toContainText(side === 'A' ? '35cm' : '65cm');
    await press('A/B 비교');
    if (side === 'A') {
      await press('현재 배치를 A로 저장');
      await press('통행 폭');
    } else {
      await expect(app.locator('.compare-change')).toContainText(
        '정면 44cm 기준 9cm 부족 → 21cm 여유',
      );
    }
    await app.close();
  }
});
test('노트에서 영상 없이 시점을 넘기고, 좁은 화면에서 질문 주소와 꼬리질문을 연다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.goto('/presentation/index.html');
  await expect(page.locator('#script .kicker')).toContainText('6분 30초 발표 · 질의응답 별도');
  await expect(page.locator('.cue h2 span')).toHaveText([
    '0:00',
    '0:30',
    '1:15',
    '1:40',
    '2:15',
    '3:10',
    '3:55',
    '4:40',
    '5:00',
    '5:50',
    '6:10',
  ]);
  await expect(page.locator('.reflections .speaker')).toHaveText(['1번', '2번', '3번', '4번']);
  await expect(page.locator('#script .end')).toContainText('6:30');
  await page.locator('#side').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('figure:visible')).toContainText('65cm');
  await page.locator('.prep summary').click();
  await expect(page.locator('.prep ol')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: '예상 질문' }).click();
  await expect(page.locator('#questions h2')).toBeInViewport();
  await expect(page.locator('.question')).toHaveCount(12);
  for (const question of await page.locator('.question').all()) {
    await question.locator('summary').click();
    await expect(question.locator('h4')).toContainText('꼬리질문');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('link', { name: '대체 영상' }).click();
  await expect(page.locator('video')).toBeInViewport();
  await page.goto('/presentation/index.html#critique');
  await expect(page.locator('#critique summary')).toBeInViewport();
  await expect(page.locator('#critique .answer')).toBeVisible();
});
