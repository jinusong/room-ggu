import { test, expect } from '@playwright/test';
import { pickSpace } from './space-picker.js';
import { freshState, makeItem, makeRoom } from '../src/data.js';
import { TOOL_COMPONENTS } from '../src/a2ui-catalog.js';
import { SURFACE_KINDS } from '../src/ui-schema.js';

async function start(page) {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
}
const say = async (page, text) => {
  await page.locator('#chat-input').fill(text);
  await page.getByRole('button', { name: '설명 보내기', exact: true }).click();
  await page.waitForFunction(() => !window.__roomggu.app.busy);
};

test('공개 A2UI 카탈로그에 앱의 모든 도구가 있다', async ({ request }) => {
  const response = await request.get('/a2ui/catalog.json');
  expect(response.ok()).toBe(true);
  const catalog = await response.json();
  expect(catalog.protocolVersion).toBe('1.0');
  expect(Object.keys(catalog.components).sort()).toEqual(Object.values(TOOL_COMPONENTS).sort());
});

test('집 초안을 실제 A2UI 카드로 렌더링한다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page);
  await say(page, '40m² 집 전체를 재팬디로 꾸며줘');
  await expect(page.locator('[data-a2ui-component=RoomGguDesign]')).toBeVisible();
  await expect(page.locator('[data-surface=design]')).toHaveAttribute('data-a2ui-version', '1.0');
  expect(errors).toEqual([]);
});

for (const [scope, label] of [
  ['room', '공간'],
  ['furniture', '가구'],
  ['app', '공통'],
]) {
  test(`${label} 도구를 실제 A2UI 카드로 렌더링한다`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page);
    if (scope === 'furniture') {
      await page.evaluate(() => {
        const { app, store } = window.__roomggu;
        store.select(app.state.items[0].id);
      });
    }
    for (const [kind, component] of Object.entries(TOOL_COMPONENTS)) {
      if (kind === 'design' || SURFACE_KINDS[kind].scope !== scope) continue;
      await page.evaluate((kind) => window.__roomggu.store.openTool(kind), kind);
      const tool = page.locator(`[data-surface="${kind}"]`).last();
      await expect(tool).toBeVisible();
      await expect(tool).toHaveAttribute('data-a2ui-component', component);
      await expect(tool).toHaveAttribute('data-a2ui-version', '1.0');
    }
    expect(errors).toEqual([]);
    await expect(page.getByRole('alert', { name: '도구 오류' })).toHaveCount(0);
  });
}

async function twoRooms(page, { sameItemId = false, oversizedDesk = false, deskX = 0 } = {}) {
  await start(page);
  const state = freshState();
  const desk = { ...makeItem('desk'), name: '서재 책상', x: deskX };
  if (oversizedDesk) desk.dims[0] = 500;
  state.name = '작업 서재';
  state.items = [desk];
  state.otherRooms = [
    {
      roomId: 'second-room',
      name: '게스트룸',
      room: makeRoom('bedroom'),
      items: [
        {
          ...makeItem('chair'),
          ...(sameItemId ? { id: desk.id } : {}),
          name: '게스트룸 의자',
        },
      ],
    },
  ];
  state.roomOrder = [state.roomId, 'second-room'];
  state.floorplan = {
    positions: { [state.roomId]: { x: 0, z: 0 }, 'second-room': { x: 6, z: 0 } },
  };
  await page.locator('#layout-file').setInputFiles({
    name: 'two-rooms.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(state)),
  });
  const picker = page.getByRole('button', { name: '선택한 방', exact: true });
  await expect(picker).toHaveAttribute('data-value', state.roomId);
  return { state, desk, picker };
}

for (const width of [320, 1440]) {
  test(`가구 목록에서 이름으로 골라 5cm·25cm 옮기고 복원한다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
    const { state } = await twoRooms(page, { deskX: 0.03 });
    if (width === 1440) {
      await page.locator('[data-view="3d"]').click();
      await expect(page.getByRole('button', { name: '3D로 볼 공간' })).toHaveAttribute(
        'data-value',
        'house',
      );
    } else {
      const expand = page.getByRole('button', { name: '대화 넓히기' });
      for (let step = 0; step < 2 && (await expand.count()); step++) await expand.press('Enter');
    }
    await page.getByRole('button', { name: '도구 열기', exact: true }).click();
    await page.getByRole('menuitem', { name: '이 방의 가구', exact: true }).click();
    const card = page.locator('[data-surface=items]');
    const row = card.getByRole('button', { name: /^서재 책상 \d/ });
    await row.press('Enter');
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    const controls = card.getByRole('group', { name: '서재 책상 위치 조정' });
    const position = controls.getByRole('status');
    await expect(position).toHaveText('방 중심에서 오른쪽 3cm');
    if (width === 1440)
      await expect(page.getByRole('button', { name: '3D로 볼 공간' })).toHaveAttribute(
        'data-value',
        state.roomId,
      );
    await row.press('ArrowRight');
    await expect(position).toHaveText('방 중심에서 오른쪽 8cm');
    await row.press('Shift+ArrowLeft');
    await expect(position).toHaveText('방 중심에서 왼쪽 17cm');
    await expect(row).toBeFocused();
    const down = controls.getByRole('button', { name: '아래 5cm 이동' });
    const bounds = await down.boundingBox();
    // 44px 버튼도 좁은 화면 배치에서 43.9999px로 잴 때가 있어 소수점 오차만 허용한다.
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(43.9);
    await down.click();
    await expect(position).toHaveText('방 중심에서 왼쪽 17cm · 아래 5cm');
    await down.press('Control+z');
    await expect(position).toHaveText('방 중심에서 왼쪽 17cm');
    await down.press('Control+Shift+z');
    await expect(position).toHaveText('방 중심에서 왼쪽 17cm · 아래 5cm');
    await page.reload();
    await row.press('Enter');
    await expect(position).toHaveText('방 중심에서 왼쪽 17cm · 아래 5cm');
  });
}

test('예시 방의 가구 이동을 되돌리면 움직인 가구만 알린다', async ({ page }) => {
  await start(page);
  await page.locator('[data-starter=items]').click();
  const row = page.locator('[data-move-item]').first();
  await row.press('ArrowRight');
  await row.press('Control+z');
  const toast = page.locator('.toast');
  await expect(toast).toContainText('침대');
  await expect(toast).not.toContainText('아바타');
});

test('같은 크기로 다시 그릴 때 평면도 픽셀과 캔버스 크기를 유지한다', async ({ page }) => {
  await start(page);
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(() => {
    const scene = window.__roomggu.app.scenes.house;
    scene.draw();
    const before = scene.png();
    const observer = new MutationObserver(() => {});
    observer.observe(scene.canvas, { attributes: true, attributeFilter: ['width', 'height'] });
    for (let i = 0; i < 10; i++) scene.draw();
    const mutations = observer.takeRecords().length;
    observer.disconnect();
    return { mutations, same: scene.png() === before, width: scene.canvas.width };
  });
  expect(result).toMatchObject({ mutations: 0, same: true });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect
    .poll(() => page.locator('#viewport-house canvas').evaluate((canvas) => canvas.width))
    .toBeLessThan(result.width);
});

test('이 방의 가구 목록은 다른 방에서 예전 방 이름과 이동을 보여 준다', async ({ page }) => {
  const { state, picker } = await twoRooms(page);
  await page.getByRole('button', { name: '도구 열기', exact: true }).click();
  await page.getByRole('menuitem', { name: '이 방의 가구', exact: true }).click();
  const card = page.locator('[data-surface=items]');
  await expect(card.getByRole('button', { name: '서재 책상 빼기' })).toBeVisible();
  await pickSpace(picker, 'second-room');
  await expect(card).toContainText('작업 서재');
  await expect(card.getByRole('button', { name: '게스트룸 의자 빼기' })).toHaveCount(0);
  await card.getByRole('button', { name: '이 공간으로 이동' }).click();
  await expect(picker).toHaveAttribute('data-value', state.roomId);
  await expect(card.getByRole('button', { name: '서재 책상 빼기' })).toBeVisible();
});

test('저장본에서 두 방의 가구 ID가 같아도 예전 치수 카드가 다른 가구를 고치지 않는다', async ({
  page,
}) => {
  const { state, desk, picker } = await twoRooms(page, { sameItemId: true });
  await page.evaluate((id) => window.__roomggu.store.select(id), desk.id);
  await page.getByRole('button', { name: '도구 열기', exact: true }).click();
  await page.getByRole('menuitem', { name: '치수 직접 입력', exact: true }).click();
  await pickSpace(picker, 'second-room');
  await page.reload();
  await page.waitForFunction(() => window.__roomggu?.ready());
  const card = page.locator('[data-surface=furniture-dims]');
  await expect(card.getByRole('textbox', { name: '가구 이름' })).toHaveCount(0);
  await expect(card).toContainText('작업 서재');
  await card.getByRole('button', { name: '이 공간으로 이동' }).click();
  await expect(picker).toHaveAttribute('data-value', state.roomId);
  await expect(card.getByRole('textbox', { name: '가구 이름' })).toHaveValue('서재 책상');
  await expect(page.locator('.composer .target')).toContainText('서재 책상');
});

test('도면의 선택과 가구 경고는 ID가 같은 다른 방의 가구에 번지지 않는다', async ({ page }) => {
  const { desk } = await twoRooms(page, { sameItemId: true, oversizedDesk: true });
  const drawn = await page.evaluate((id) => {
    const { app, store } = window.__roomggu;
    const { house } = app.scenes;
    const item = house.item;
    const painted = [];
    house.item = function (ctx, object, labels) {
      if (object.id === id)
        painted.push({ name: object.name, selected: labels.selected, warn: labels.warn });
      return item.call(this, ctx, object, labels);
    };
    try {
      store.select(id);
      house.selected = app.selected;
      house.draw();
    } finally {
      house.item = item;
    }
    return painted.slice(-2);
  }, desk.id);
  expect(drawn).toEqual([
    { name: '서재 책상', selected: true, warn: true },
    { name: '게스트룸 의자', selected: false, warn: false },
  ]);
});

test('다른 방에서 실행 취소하면 같은 ID의 가구가 선택된 채 남지 않는다', async ({ page }) => {
  const { desk, state, picker } = await twoRooms(page, { sameItemId: true });
  await page.getByRole('button', { name: '방 편집', exact: true }).click();
  await page.getByRole('textbox', { name: '방 이름' }).fill('이름을 바꾼 서재');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await pickSpace(picker, 'second-room');
  await page.evaluate((id) => window.__roomggu.store.select(id), desk.id);
  const target = page.locator('.composer .target');
  await expect(target).toContainText('게스트룸 의자');
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  await expect(picker).toHaveAttribute('data-value', state.roomId);
  await expect(target).toContainText('작업 서재');
  await expect(target).not.toContainText('서재 책상');
});

test('오래된 카드에서 방을 이동하면 그 카드에 초점과 스크롤 위치를 남긴다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { state, picker } = await twoRooms(page);
  await page.evaluate(() => window.__roomggu.store.openTool('room-size'));
  const chip = page.locator('[data-surface-chip=room-size]');
  await pickSpace(picker, 'second-room');
  await page.evaluate(() => {
    const { store } = window.__roomggu;
    for (let i = 0; i < 6; i++) store.openTool('help');
  });
  await chip.click();
  const card = page.locator('[data-surface=room-size]');
  await card.getByRole('button', { name: '이 공간으로 이동' }).press('Enter');
  await expect(picker).toHaveAttribute('data-value', state.roomId);
  await expect(card).toBeFocused();
  await expect(card.getByRole('textbox', { name: '방 가로', exact: true })).toBeInViewport();
});

test('카드에서 방에 돌아간 뒤 대화를 다시 펼치면 최신 위치가 보인다', async ({ page }) => {
  const { state, picker } = await twoRooms(page);
  await page.evaluate(() => window.__roomggu.store.openTool('room-size'));
  await pickSpace(picker, 'second-room');
  await page.evaluate(() => {
    const { store } = window.__roomggu;
    for (let i = 0; i < 8; i++) store.openTool('help');
  });
  await page.locator('[data-surface-chip=room-size]').click();
  await page.getByRole('button', { name: '이 공간으로 이동' }).click();
  await expect(picker).toHaveAttribute('data-value', state.roomId);
  await page.getByRole('button', { name: '대화 접기', exact: true }).click();
  await page.getByRole('button', { name: '대화 펼치기', exact: true }).click();
  const thread = page.getByRole('log', { name: '상담 대화' });
  await expect.poll(() => thread.evaluate((el) => el.scrollTop > 0)).toBe(true);
  await expect(thread.getByText(/^작업 서재:/).last()).toBeInViewport();
});

test('900px에서 대화를 여러 번 다시 열어도 마지막 방 이동 기록이 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 830 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const { id, room } = await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    const room = app.state.roomId;
    store.openTool('room-size');
    const id = 'tool-' + app.thread.at(-1).surfaces[0].id;
    store.addSpace('bedroom');
    for (let i = 0; i < 7; i++) store.openTool('help');
    return { id, room };
  });
  const picker = page.getByRole('button', { name: '선택한 방', exact: true });
  const other = await picker.getAttribute('data-value');
  const card = page.locator(`[data-a2ui-surface="${id}"]`);
  for (let i = 0; i < 3; i++) {
    if (i) await pickSpace(picker, other);
    const folded = page.locator(`button[data-a2ui-surface="${id}"]`);
    if (await folded.count()) await folded.click();
    await card.getByRole('button', { name: '이 공간으로 이동' }).press('Enter');
    await expect(picker).toHaveAttribute('data-value', room);
    await page.getByRole('button', { name: '대화 접기', exact: true }).click();
    await page.getByRole('button', { name: '대화 펼치기', exact: true }).click();
    const latest = page.getByRole('log', { name: '상담 대화' }).locator(':scope > :last-child');
    await expect(latest).toBeInViewport();
  }
});

test('다른 방에 놓은 초안의 이전 카드를 새로고침 뒤에도 배치한 방에서 연다', async ({ page }) => {
  const { state, picker } = await twoRooms(page);
  await page.evaluate(() => window.__roomggu.store.createDraft('chair'));
  await pickSpace(picker, 'second-room');
  const card = page.locator('[data-surface=furniture-size]');
  await card.getByRole('button', { name: '방에 놓기', exact: true }).click();
  await expect(card).toContainText('방에 놓임');
  await page.reload();
  await expect(card).toContainText('방에 놓임');
  await pickSpace(picker, state.roomId);
  await expect(card).toContainText('게스트룸');
  await card.getByRole('button', { name: '이 공간으로 이동' }).press('Enter');
  await expect(picker).toHaveAttribute('data-value', 'second-room');
  await expect(card).toContainText('방에 놓임');
});

test('저장된 대화에서 ID가 빠진 답과 도구가 있어도 앞뒤 기록이 남는다', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'room-ggu-thread-v1';
    if (localStorage.getItem(key)) return;
    localStorage.setItem(
      key,
      JSON.stringify({
        turns: [
          { id: 'known', role: 'user', text: '이전에 묻던 방 크기' },
          {
            role: 'assistant',
            text: '이어서 방 크기를 정해요',
            surfaces: [{ kind: 'room-size', target: { type: 'room' } }],
          },
        ],
      }),
    );
  });
  await start(page);
  const thread = page.getByRole('log', { name: '상담 대화' });
  await expect(thread).toContainText('이전에 묻던 방 크기');
  const card = thread.locator('[data-surface=room-size]');
  await card.getByRole('textbox', { name: '방 가로', exact: true }).fill('6');
  await page.reload();
  await expect(thread).toContainText('이어서 방 크기를 정해요');
  await expect(card.getByRole('textbox', { name: '방 가로', exact: true })).toHaveValue('6');
});

test('잘못된 카드 하나는 오류·복구를 제공하고 입력·배치·다른 도구를 보존한다', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.__roomggu.store.openTool('room-size'));
  const before = await page.evaluate(() => JSON.stringify(window.__roomggu.app.state));
  await page.locator('#chat-input').fill('아직 보내지 않은 설명');
  await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    app.thread.at(-1).surfaces[0].kind = 'iframe';
    store.emit();
  });
  await expect(page.getByRole('alert', { name: '도구 오류' })).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.locator('#chat-input')).toHaveValue('아직 보내지 않은 설명');
  expect(await page.evaluate(() => JSON.stringify(window.__roomggu.app.state))).toBe(before);
  await page.evaluate(() => {
    window.__roomggu.app.thread.at(-1).surfaces[0].kind = 'room-size';
  });
  await page.getByRole('button', { name: '도구 다시 열기', exact: true }).click();
  await expect(page.locator('[data-a2ui-component=RoomGguRoomSize]')).toBeVisible();
  await expect(page.getByRole('alert', { name: '도구 오류' })).toHaveCount(0);
});

for (const width of [1440, 390, 320])
  test(`${width}px: A2UI 카드 재열기·직접 치수 수정·기록 복원·대화 비우기`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await start(page);
    await page.evaluate(() => window.__roomggu.store.openTool('room-size'));
    await page.evaluate(() => window.__roomggu.store.openTool('help'));
    const folded = page.locator('[data-surface-chip=room-size]');
    await expect(folded).toHaveAttribute('data-a2ui-component', 'RoomGguRoomSize');
    // 이 클릭은 SDK가 해석한 action closure를 거쳐 현재 카드를 연다.
    await folded.click();
    const panel = page.locator('[data-surface=room-size]');
    await expect(panel).toBeVisible();
    const input = panel.getByRole('textbox', { name: '방 가로', exact: true });
    await input.fill('6');
    await input.blur();
    expect(await page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(6);
    await page.reload();
    await page.waitForFunction(() => window.__roomggu?.ready());
    expect(await page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(6);
    await expect(page.locator('[data-a2ui-component=RoomGguRoomSize]')).toHaveCount(1);
    await expect(page.locator('[data-a2ui-component=RoomGguHelp]')).toHaveCount(1);
    await expect(page.locator('#chat-input')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: '새 대화', exact: true }).click();
    await page.getByRole('button', { name: '대화 지우기', exact: true }).click();
    await expect(page.locator('[data-a2ui-surface]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__roomggu.app.state.room.w)).toBe(6);
  });
