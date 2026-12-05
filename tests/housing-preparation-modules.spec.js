import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function result(page) {
  await page.goto('/?tool=housing');
  await page.locator('[name=referenceDate]').fill('2026-12-05');
  await page.getByRole('radio', { name: '청년 계층', exact: true }).check();
  await page.locator('[name=birthDate]').fill('2001-08-28');
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.locator('[name=income]').fill('250.4321');
  await page.locator('[name=assets]').fill('1234.5678');
  await page.getByRole('button', { name: '기본 결과 보기', exact: true }).click();
}

for (const width of [1440, 1024, 900, 390, 320])
  test(`준비 기록·치수·메모를 ${width}px에서 이어서 쓰고 배치에는 직접 추가한다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width < 400 ? 844 : 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await result(page);
    const checklist = page.locator('.housing-preparation');
    await checklist.getByRole('checkbox').first().check();
    const notes = page.locator('.housing-furniture-notes');
    await notes.getByRole('spinbutton', { name: '침대 가로 (cm)' }).fill('100');
    await notes.getByRole('spinbutton', { name: '침대 깊이 (cm)' }).fill('200');
    await notes.getByRole('spinbutton', { name: '책상 가로 (cm)' }).fill('120');
    await notes.getByRole('spinbutton', { name: '책상 깊이 (cm)' }).fill('60');
    await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
    await expect(notes.getByRole('status')).toContainText('저장했어요');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '준비 메모 내려받기', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^룸꾸-입주준비-\d{4}-\d{2}-\d{2}\.html$/);
    const html = await readFile(await download.path(), 'utf8');
    expect(html).toContain('☑ 모집 대상과 신청 일정 확인');
    expect(html).toContain('100 cm');
    expect(html).not.toMatch(/250\.4321|1234\.5678|2001-08-28/);
    expect(
      await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
    ).not.toMatch(/250\.4321|1234\.5678|2001-08-28/);
    await page.reload();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
    await result(page);
    await expect(checklist.getByRole('checkbox').first()).toBeChecked();
    await expect(notes.getByRole('spinbutton', { name: '침대 가로 (cm)' })).toHaveValue('100');
    expect(
      await page.locator('.housing-check').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    if (width === 1440 || width === 390) {
      await notes.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: `/tmp/room-ggu-modules-${width}.png` });
    }
    await page.getByText('지원 도면에서 가구 배치 체험하기', { exact: true }).click();
    await page.getByRole('link', { name: '16A · 16.98㎡ 가구 놓기' }).click();
    await expect(page.locator('[data-furniture="bed"]')).toHaveCount(0);
    if (width <= 740) await page.getByRole('button', { name: '가구 추가', exact: true }).click();
    await page.getByRole('button', { name: '침대 100 × 200 cm 불러오기', exact: true }).click();
    await expect(page.getByRole('spinbutton', { name: '가로 (cm)', exact: true })).toHaveValue(
      '100',
    );
    await expect(page.getByRole('spinbutton', { name: '깊이 (cm)', exact: true })).toHaveValue(
      '200',
    );
    await expect(page.locator('[data-furniture="bed"]')).toHaveCount(0);
    await page.getByRole('button', { name: '평면도에 놓기', exact: true }).click();
    await expect(page.locator('[data-furniture="bed"]')).toHaveCount(1);
    const placed = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('room-ggu-housing-s12-v1-16A')),
    );
    expect(placed[0].dims[0]).toBe(100);
    expect(placed[0].dims[2]).toBe(200);
    await result(page);
    await page.getByRole('button', { name: '치수 메모 지우기', exact: true }).click();
    await checklist.getByRole('button', { name: '체크 기록 지우기', exact: true }).click();
    await page.reload();
    await result(page);
    await expect(checklist.locator('input:checked')).toHaveCount(0);
    await expect(notes.getByRole('spinbutton', { name: '침대 가로 (cm)' })).toHaveValue('');
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('room-ggu-housing-s12-v1-16A')).length,
      ),
    ).toBe(1);
    expect(errors).toEqual([]);
  });

test('부분 치수·범위 오류는 저장하지 않고 수정하면 복구한다', async ({ page }) => {
  await result(page);
  const notes = page.locator('.housing-furniture-notes');
  const width = notes.getByRole('spinbutton', { name: '침대 가로 (cm)' }),
    depth = notes.getByRole('spinbutton', { name: '침대 깊이 (cm)' });
  await width.fill('100');
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
  await expect(depth).toBeFocused();
  await expect(depth).toHaveAttribute('aria-invalid', 'true');
  await depth.fill('200');
  await expect(depth).not.toHaveAttribute('aria-invalid', 'true');
  await width.fill('1500.1');
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
  await expect(width).toBeFocused();
  expect(
    await page.evaluate(() => localStorage.getItem('room-ggu-housing-furniture-notes-v1')),
  ).toBeNull();
  await width.fill('100');
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
  await expect(notes.getByRole('status')).toContainText('저장했어요');
});

test('저장소가 막혀도 진단·체크·치수 메모와 다운로드는 현재 화면에서 사용한다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem', 'removeItem'])
      Storage.prototype[name] = () => {
        throw Error('blocked');
      };
  });
  await result(page);
  await page.locator('.housing-preparation').getByRole('checkbox').first().check();
  await expect(page.getByText(/이 브라우저에 체크 기록을 저장하지 못했어요/)).toBeVisible();
  const notes = page.locator('.housing-furniture-notes');
  await notes.getByRole('spinbutton', { name: '침대 가로 (cm)' }).fill('100');
  await notes.getByRole('spinbutton', { name: '침대 깊이 (cm)' }).fill('200');
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
  await expect(notes.getByRole('status')).toContainText('저장하지 못했어요');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '준비 메모 내려받기', exact: true }).click(),
  ]);
  expect(await readFile(await download.path(), 'utf8')).toContain('100 cm');
  await page.getByRole('button', { name: '체크 기록 지우기', exact: true }).click();
  await expect(page.getByText(/저장 기록을 지우지 못했어요/)).toBeVisible();
});
