import { expect, test } from '@playwright/test';

async function start(page, width = 900, height = 720) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => window.__roomggu.store.dismissToast());
}

async function say(page, text) {
  await page.locator('#chat-input').fill(text);
  await page.getByRole('button', { name: '설명 보내기', exact: true }).click();
}

for (const [width, height] of [
  [900, 720],
  [1024, 768],
  [1440, 900],
]) {
  test(`상담 헤더와 가구 바로가기를 가림 없이 조작한다 (${width}px)`, async ({ page }) => {
    await start(page, width, height);
    await say(page, '책상 하나 놓아줘');
    const header = page.locator('.sheet-head');
    expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const button of await header.getByRole('button').all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(
        await button.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        }),
      ).toBe(true);
    }
    await expect(page.locator('.target')).toContainText('미배치 초안');
    const draft = await page.evaluate(() => structuredClone(window.__roomggu.app.draft));
    await page.getByRole('button', { name: '가구 찾기', exact: true }).click();
    await expect(page.locator('[data-surface=catalog]')).toBeVisible();
    expect(await page.evaluate(() => window.__roomggu.app.draft)).toEqual(draft);
    await expect(page.locator('#chat-input')).toBeInViewport({ ratio: 1 });
    // 최신 카탈로그 자체가 길어도 그 위에 복귀 버튼을 덮지 않는다.
    await expect(page.getByRole('button', { name: '최근 대화', exact: true })).toHaveCount(0);
  });
}

test('작업대의 벽과 바닥 설정을 한 번에 연다', async ({ page }) => {
  await start(page);
  await page.locator('[data-starter=finishes]').click();
  await expect(page.locator('[data-surface=finishes]')).toBeVisible();
  await expect(page.locator('#chat-input')).toBeInViewport({ ratio: 1 });
});

test('이전 대화를 읽다가 최근 대화로 한 번에 돌아간다', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'room-ggu-thread-v1',
      JSON.stringify({
        turns: Array.from({ length: 80 }, (_, n) => ({
          id: `saved-${n}`,
          role: n % 2 ? 'assistant' : 'user',
          text: `이전 대화 ${n + 1}`,
        })),
      }),
    );
  });
  await start(page);
  const thread = page.getByRole('log', { name: '상담 대화' });
  await expect(thread.getByText('이전 대화 80', { exact: true })).toBeInViewport();
  await thread.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
  const latest = page.getByRole('button', { name: '최근 대화', exact: true });
  await expect(latest).toBeVisible();
  await latest.press('Enter');
  await expect(thread.getByText('이전 대화 80', { exact: true })).toBeInViewport();
  await expect(thread).toBeFocused();
  await expect(latest).toHaveCount(0);
});

test('파일 오류에서 입력한 글을 보존하고 파일을 다시 고른다', async ({ page }) => {
  await start(page);
  await page.locator('#chat-input').fill('이 방에 책상도 놓아줘');
  await page.evaluate(() => window.__roomggu.store.importJSON({ size: 1, text: async () => '{' }));
  await expect(page.locator('.photo-error')).toContainText('JSON 형식');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '파일 다시 선택', exact: true }).click();
  await chooser;
  await expect(page.locator('#chat-input')).toHaveValue('이 방에 책상도 놓아줘');
});

for (const width of [320, 390]) {
  test(`작은 화면의 상담 입력과 가구 찾기가 가려지지 않는다 (${width}px)`, async ({ page }) => {
    await start(page, width, 844);
    await page.evaluate(() => window.__roomggu.store.setSheet('full'));
    await say(page, '책상 하나 놓아줘');
    const input = page.locator('#chat-input');
    await expect(input).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: '가구 찾기', exact: true })).toBeInViewport({
      ratio: 1,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: '가구 찾기', exact: true }).click();
    await expect(page.locator('[data-surface=catalog]')).toBeVisible();
  });
}
