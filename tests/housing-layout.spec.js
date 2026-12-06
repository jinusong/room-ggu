import { test, expect } from '@playwright/test';

const item = (page, type) => page.locator('[data-furniture="' + type + '"]');
const add = (page) => page.getByRole('button', { name: '평면도에 놓기' });
const choose = (page, type) => page.getByRole('radio', { name: new RegExp(type) }).check();
async function checkDrawing(page, file) {
  const trigger = page.getByRole('button', { name: '도면 정보' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '도면 정보' });
  await expect(dialog.getByRole('link', { name: /원본 평면도/ })).toHaveAttribute(
    'href',
    new RegExp(file),
  );
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
}
const stored = (page, type) =>
  page.evaluate(
    (type) => JSON.parse(localStorage.getItem('room-ggu-housing-s12-v1-' + type)),
    type,
  );

test('공통 템플릿 전환 뒤에도 기존 저장 배치와 옛 주택형 선택 값을 복원한다', async ({ page }) => {
  const legacy = {
    id: 'legacy-bed',
    type: 'bed',
    name: '침대',
    dims: [100, 55, 200],
    sources: ['배치 입력값', '유형 기본값', '배치 입력값'],
    color: '#b29a80',
    x: 0.69,
    z: 0.0675,
    angle: 270,
  };
  await page.goto('/?view=housing');
  await page.evaluate((bed) => {
    localStorage.setItem('room-ggu-housing-s12-v1-16A', JSON.stringify([bed]));
    localStorage.setItem('room-ggu-housing-s12-v1-last', '16A');
  }, legacy);
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  await expect(item(page, 'bed')).toHaveCount(1);
  expect(await stored(page, '16A')).toEqual([legacy]);
  await page.getByRole('button', { name: '도면 정보' }).click();
  await expect(page.getByRole('dialog', { name: '도면 정보' })).toContainText('공식 도면 기반');
  await page.keyboard.press('Escape');
  await choose(page, '26A');
  await choose(page, '16A');
  await page.reload();
  await expect(item(page, 'bed')).toHaveCount(1);
  expect(await stored(page, '16A')).toEqual([legacy]);
});

test('행복주택에서 가구를 놓고 돌린 뒤 주택형별 배치를 다시 연다', async ({ page }) => {
  const errors = [],
    models = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (/huggingface|mlc-ai.github.io|ai-worker/.test(r.url())) models.push(r.url());
  });
  await page.goto('/?view=housing');
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  await expect(page.getByRole('heading', { name: '16A 평면도' })).toBeVisible();
  await checkDrawing(page, '69101639');
  await add(page).click();
  await expect(item(page, 'bed')).toHaveCount(1);
  const first = (await stored(page, '16A'))[0];
  await page.getByRole('button', { name: '90° 회전' }).click();
  await expect
    .poll(async () => (await stored(page, '16A'))[0].angle)
    .toBe((first.angle + 90) % 360);
  await page.getByLabel('가구 색상').selectOption('#83917d');
  await choose(page, '책상');
  await page.getByRole('spinbutton', { name: '가로 (cm)' }).fill('120');
  await add(page).click();
  await expect(item(page, 'desk')).toHaveCount(1);
  await choose(page, '26A');
  await expect(item(page, 'bed')).toHaveCount(0);
  await checkDrawing(page, '69101641');
  await add(page).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: '26A 평면도' })).toBeVisible();
  await expect(item(page, 'desk')).toHaveCount(1);
  await item(page, 'desk').click();
  await page.getByRole('button', { name: '선택한 가구 삭제' }).click();
  await expect(item(page, 'desk')).toHaveCount(0);
  await choose(page, '16A');
  await expect(item(page, 'bed')).toHaveCount(1);
  await expect(item(page, 'desk')).toHaveCount(1);
  expect((await stored(page, '16A'))[0].color).toBe('#83917d');
  await page.getByRole('spinbutton', { name: '가로 (cm)' }).fill('1000');
  await add(page).click();
  await expect(page.getByRole('status')).toContainText('빈자리');
  expect((await stored(page, '16A')).length).toBe(2);
  expect(errors).toEqual([]);
  expect(models).toEqual([]);
});

test('작은 화면에서 도면과 가구 입력 사이를 오가고 저장소 없이도 배치한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw Error('storage blocked');
    };
  });
  await page.goto('/?view=housing');
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  const dock = page.getByRole('button', { name: '가구 추가', exact: true });
  await expect(dock).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: '놓은 가구 0' }).click();
  await expect(page.getByText('아직 놓은 가구가 없어요')).toBeVisible();
  await page.getByRole('button', { name: '첫 가구 고르기' }).click();
  const sheet = page.getByRole('dialog', { name: '가구 배치' });
  await sheet.getByLabel('가로 (cm)').fill('1000');
  await add(sheet).click();
  await expect(sheet.getByRole('alert')).toContainText('빈자리');
  await expect(sheet.getByLabel('가로 (cm)')).toHaveValue('1000');
  await sheet.getByLabel('가로 (cm)').fill('100');
  await add(sheet).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: '거실 확대' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(item(page, 'bed')).toHaveCount(1);
  await page.getByRole('button', { name: '놓은 가구 1' }).click();
  await sheet.getByRole('button', { name: /침대 1/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('옆에 남는 폭 · 추정')).toBeVisible();
  await expect(dock).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.hp-storage')).toContainText('화면에만');
  await choose(page, '26A');
  await choose(page, '16A');
  await expect(item(page, 'bed')).toHaveCount(1);
  expect(await page.locator('.hp-app').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test('도면에서 가구를 이동하고 벽 밖으로 놓으면 이전 위치를 지킨다', async ({ page }) => {
  await page.goto('/?view=housing');
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  await choose(page, '26A');
  await choose(page, '의자');
  await add(page).click();
  const chair = item(page, 'chair');
  await chair.focus();
  const initial = (await stored(page, '26A'))[0];
  await chair.press('ArrowRight');
  await expect.poll(async () => (await stored(page, '26A'))[0].z).toBeCloseTo(initial.z + 0.05);
  await page.getByRole('button', { name: '거실 확대' }).click();
  const before = (await stored(page, '26A'))[0];
  const box = await chair.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 18, y, { steps: 4 });
  await page.mouse.up();
  const moved = (await stored(page, '26A'))[0];
  expect(moved.z).toBeGreaterThan(before.z);
  await page.mouse.down();
  await page.mouse.move(x, 2, { steps: 4 });
  await page.mouse.up();
  expect((await stored(page, '26A'))[0]).toEqual(moved);
  await expect(page.getByRole('status')).toContainText('원래 자리');
});

test.describe('터치로 가구 옮기기', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('휴대폰 스크롤이 가구 드래그를 취소하지 않는다', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Chrome 터치 입력으로 검증');
    await page.goto('/?view=housing');
    await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
    await choose(page, '26A');
    await page.getByRole('button', { name: '가구 추가', exact: true }).tap();
    await choose(page, '의자');
    await add(page).tap();
    const chair = item(page, 'chair');
    await chair.scrollIntoViewIfNeeded();
    const box = await chair.boundingBox(),
      x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    const before = (await stored(page, '26A'))[0];
    const client = await context.newCDPSession(page);
    for (const [type, delta] of [
      ['touchStart', 0],
      ['touchMove', 7],
      ['touchMove', 15],
      ['touchEnd', null],
    ]) {
      await client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: delta === null ? [] : [{ x: x + delta, y }],
      });
    }
    await expect.poll(async () => (await stored(page, '26A'))[0].z).toBeGreaterThan(before.z);
  });
});

test('가구 배치에서 별도 SH 공고 자가진단을 열고 원래 배치로 돌아간다', async ({ page }) => {
  await page.goto('/?view=housing');
  await page.getByRole('link', { name: '16A 가구 배치 시작' }).click();
  await choose(page, '26A');
  await add(page).click();
  await page.getByRole('button', { name: '다른 도구' }).click();
  await page.getByRole('link', { name: /행복주택 간편 자가진단/ }).click();
  await expect(page.getByRole('heading', { name: '행복주택 간편 자가진단' })).toBeVisible();
  await expect(page.getByRole('group', { name: '확인할 신청 계층', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /가구 배치로 돌아가기/ }).click();
  await expect(page.getByRole('heading', { name: '26A 평면도' })).toBeVisible();
  await expect(item(page, 'bed')).toHaveCount(1);
});
