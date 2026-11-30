import { test, expect } from '@playwright/test';

async function start(page) {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
}

async function say(page, text) {
  await page.locator('#chat-input').fill(text);
  await page.getByRole('button', { name: '설명 보내기', exact: true }).click();
}

const drafts = (page) =>
  page.evaluate(() => {
    const { draft, queue } = window.__roomggu.app;
    return { draft, queue };
  });

test('모두 놓기를 취소하면 가구를 수정한 초안과 대기 순서로 되돌린다', async ({ page }) => {
  await start(page);
  await say(page, '가로 124cm 책상 하나랑 의자 두 개 추가해줘');
  const batch = page.getByRole('button', { name: '모두 놓기', exact: true });
  await expect(batch).toBeVisible();
  const prepared = await drafts(page);
  expect(prepared.draft.dims[0]).toBe(124);
  expect(prepared.queue.map((item) => item.type)).toEqual(['chair', 'chair']);
  await batch.click();
  await expect(page.locator('.msg.assistant').last()).toContainText('방에 놓았어요');
  await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('#undo').click();
  expect(await drafts(page)).toEqual(prepared);
  await expect(page.locator('.draft-note')).toContainText('책상 초안');
  await page.locator('#redo').click();
  expect(await drafts(page)).toEqual({ draft: null, queue: [] });
  await page.locator('#undo').click();
  expect(await drafts(page)).toEqual(prepared);
  await say(page, '가로만 127cm로 바꿔줘');
  await expect.poll(async () => (await drafts(page)).draft.dims[0]).toBe(127);
  await expect(page.locator('#redo')).toBeDisabled();
  expect((await drafts(page)).queue).toEqual(prepared.queue);
});

test('모두 놓기가 실패하면 같은 초안을 잃지 않고 배치를 다시 시도한다', async ({ page }) => {
  await start(page);
  await say(page, '방 가로 160cm, 세로 100cm로 바꿔줘');
  await say(page, '책상 두 개 추가해줘');
  const before = await drafts(page);
  await page.getByRole('button', { name: '모두 놓기', exact: true }).click();
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText('빈자리가 없어요');
  expect(await drafts(page)).toEqual(before);
  await expect(reply.getByRole('button', { name: '하나만 놓기' })).toBeVisible();
  await expect(reply.getByRole('button', { name: '모두 다시 놓기' })).toBeVisible();
  await reply.getByRole('button', { name: '하나만 놓기' }).click();
  await expect.poll(async () => (await drafts(page)).queue).toEqual([]);
  expect((await drafts(page)).draft.id).toBe(before.queue[0].id);
});

test('규격 미리보기는 포커스한 카드에만 표시되고 새 초안에 섞이지 않는다', async ({ page }) => {
  await start(page);
  await say(page, '책상 하나 추가해줘');
  await say(page, '방에 놓아줘');
  await say(page, '침대 추가해줘');
  await page.locator('[data-surface-chip="furniture-size"]').first().click();
  const cards = page.locator('section[data-surface="furniture-size"]');
  await expect(cards).toHaveCount(2);
  const bed = cards.last().locator('.size-card').first();
  await bed.focus();
  await expect(bed).toHaveClass(/is-preview/);
  await expect(cards.first().locator('.is-preview')).toHaveCount(0);
  const ghost = await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    store.createDraft('chair');
    return { draft: app.draft.dims, ghost: app.scenes.house.ghostItem?.dims };
  });
  expect(ghost.ghost).toEqual(ghost.draft);
});

test('다른 가구를 고르면 직전에 놓은 가구의 회전 단추를 숨긴다', async ({ page }) => {
  await start(page);
  await say(page, '의자 추가해줘');
  await say(page, '방에 놓아줘');
  const turn = page.locator('.msg.assistant').last();
  await expect(turn.getByRole('button', { name: '90° 돌리기' })).toBeVisible();
  const chair = await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    const id = app.selected;
    store.select(app.state.items.find((item) => item.id !== id).id);
    return id;
  });
  await expect(turn.getByRole('button', { name: '90° 돌리기' })).toHaveCount(0);
  await expect(turn.getByRole('button', { name: '다른 가구' })).toBeVisible();
  await page.evaluate((id) => window.__roomggu.store.select(id), chair);
  await expect(turn.getByRole('button', { name: '90° 돌리기' })).toBeVisible();
});

test('배치 뒤 별도 초안을 작성했다면 앞 배치만 되돌린다', async ({ page }) => {
  await start(page);
  await say(page, '책상 하나랑 의자 하나 추가해줘');
  const initial = await drafts(page);
  await page.getByRole('button', { name: '모두 놓기', exact: true }).click();
  await say(page, '가로 188cm 침대 추가해줘');
  const later = await drafts(page);
  await page.locator('#undo').click();
  expect(await drafts(page)).toEqual(later);
  await page.locator('#redo').click();
  expect(await drafts(page)).toEqual(later);
  const placed = await page.evaluate(() => window.__roomggu.app.state.items.map((i) => i.type));
  expect(placed).toEqual(expect.arrayContaining([initial.draft.type, initial.queue[0].type]));
});

test('320px에서도 일괄 배치 실패 뒤 재시도 단추와 입력창을 볼 수 있다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await start(page);
  await say(page, '방 가로 160cm, 세로 100cm로 바꿔줘');
  await say(page, '책상 두 개 추가해줘');
  await page.getByRole('button', { name: '모두 놓기', exact: true }).click();
  const reply = page.locator('.msg.assistant').last();
  for (const name of ['하나만 놓기', '모두 다시 놓기'])
    await expect(reply.getByRole('button', { name })).toBeInViewport({ ratio: 0.95 });
  await expect(page.locator('#chat-input')).toBeInViewport();
});
