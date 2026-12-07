import { test, expect } from '@playwright/test';

// 핵심 과업 하나를 끝까지 따라간다: 치수를 한 번 적고 → 두 주택형 비교 → 고른 배치로 편집 →
// 다른 주택형에 같은 치수로 이어 놓기 → 링크로 보내고 다시 열기 → 3D 편집기에서 같은 판정.
// 12-07 재검토에서 치수를 다시 입력하던 세 지점과 도면·편집기의 판정이 어긋나던 지점을 막는다.
const fill = async (page) => {
  for (const [key, value] of Object.entries({
    'bed-width': '100',
    'bed-depth': '200',
    'desk-width': '120',
    'desk-depth': '60',
  }))
    await page.locator(`[name="${key}"]`).fill(value);
};

test('첫 화면에서 치수를 한 번 적고 비교·편집·이어 놓기·공유·3D까지 다시 입력하지 않는다', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => localStorage.setItem('room-ggu-model', 'off'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /행복주택에 들어갈까/ })).toBeInViewport();
  await page.getByRole('link', { name: '내 가구로 확인하기' }).click();
  await expect(page).toHaveURL(/tool=furniture-fit/);
  await fill(page);
  await page.getByRole('button', { name: '두 주택형에 놓아 보기' }).click();
  const card = page.getByRole('article', { name: '16A 시험 배치' });
  await expect(card.locator('[data-trial-item]')).toHaveCount(2);

  // 1) 비교 카드의 링크가 찾은 자리를 그대로 편집기로 넘긴다.
  const popup = page.waitForEvent('popup');
  await card.getByRole('link', { name: /이 배치로 16A 도면 편집/ }).click();
  const studio = await popup;
  await expect(studio.getByRole('heading', { name: '16A 평면도' })).toBeVisible();
  await expect(studio.locator('[data-furniture]')).toHaveCount(2);
  await expect(
    studio.getByRole('status').filter({ hasText: '링크에 담긴 배치를 열었어요' }),
  ).toBeVisible();
  await expect(studio).toHaveURL(/type=16A$/);

  // 2) 빈 26A에서는 16A 가구를 같은 치수로 한 번에 놓는다.
  await studio.locator('label').filter({ hasText: '26A' }).click();
  const carry = studio.getByRole('group', { name: '이어 놓을 가구' });
  await expect(carry).toContainText('침대 100 × 200 cm · 책상 120 × 60 cm');
  await carry.getByRole('button', { name: '같은 치수로 놓기' }).click();
  await expect(studio.locator('[data-furniture]')).toHaveCount(2);
  await expect(studio.locator('.hp-message')).toContainText('16A와 같은 치수로 가구 2개');

  // 3) 링크로 보내고 다른 사람(새 탭, 이미 다른 배치가 있음)이 열면 바꿀지 묻고 되돌릴 수 있다.
  await studio.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(Error('blocked'));
  });
  await studio.getByRole('button', { name: '배치 링크 복사' }).click();
  const link = await studio.getByRole('textbox', { name: '이 주소를 복사하세요' }).inputValue();
  expect(link).toMatch(/type=26A#v=1&bed=100x200@/);
  const other = await context.newPage();
  await other.goto('/?notice=2015122300020960&type=26A');
  await other.evaluate(() => localStorage.setItem('room-ggu-housing-s12-v1-26A', '[]'));
  await other.reload();
  await other.getByRole('button', { name: '평면도에 놓기' }).click();
  await expect(other.locator('[data-furniture]')).toHaveCount(1);
  await other.goto('about:blank');
  await other.goto(link);
  const banner = other.getByRole('region', { name: '링크로 받은 배치' });
  await expect(banner).toContainText('가구 2개');
  await banner.getByRole('button', { name: '링크 배치로 바꾸기' }).click();
  await expect(other.locator('[data-furniture]')).toHaveCount(2);
  await banner.getByRole('button', { name: '이전 배치로 되돌리기' }).click();
  await expect(other.locator('[data-furniture]')).toHaveCount(1);
  await other.reload();
  await expect(other.locator('[data-furniture]')).toHaveCount(1);
  await other.close();

  // 4) 같은 배치를 3D 편집기로 옮겨도 문·통로 경고 없이 열린다(도면 화면과 같은 판정).
  await studio.getByRole('button', { name: '룸꾸로 불러오기 · 3D' }).click();
  await studio.getByRole('button', { name: '불러와서 3D 보기' }).click();
  await expect(studio).toHaveURL(/editor=free/);
  await studio.waitForFunction(() => window.__roomggu?.ready());
  // 편집기 상단의 문제 안내(방을 넘는/문 앞을 막는/창 앞을 가리는/겹친 가구)가 하나도 없어야 한다.
  expect(
    await studio.evaluate(() => window.__roomggu.app.state.items.length),
  ).toBeGreaterThanOrEqual(2);
  await expect(
    studio.getByText(/방을 넘는 가구|문 앞을 막는 가구|창 앞을 가리는 가구|겹친 가구/),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('주방 통로를 막은 기존 저장본은 지우지 않고 불러와 옮기라고 알린다', async ({ page }) => {
  await page.goto('/?notice=2015122300020960&type=16A');
  // 통로 규칙을 더하기 전에 저장했을 법한 배치: 책상 하나가 주방에서 거실로 들어오는 자리를 막는다.
  await page.evaluate(() =>
    localStorage.setItem(
      'room-ggu-housing-s12-v1-16A',
      JSON.stringify([
        {
          id: 'old-desk',
          type: 'desk',
          name: '책상',
          dims: [60, 75, 40],
          sources: ['배치 입력값', '기본', '배치 입력값'],
          color: '#b29a80',
          x: -0.4875,
          z: -1.1825,
          angle: 0,
        },
      ]),
    ),
  );
  await page.reload();
  await expect(page.locator('[data-furniture]')).toHaveCount(1);
  await expect(page.locator('.hp-blocked')).toContainText(
    '주방 통로 앞을 막은 가구가 있어요: 책상',
  );
  // 도면에서도 끌기 중 오류와 같은 점선으로 어느 가구인지 보인다.
  await expect(page.locator('[data-furniture=desk] [stroke-dasharray="8 4"]')).toHaveCount(1);
});
