import { test, expect } from '@playwright/test';
import { pickSpace } from './space-picker.js';
import { exampleState, freshState, makeItem, makeRoom, spaces } from '../src/data.js';
import { connections, DOOR, floorplanWarnings } from '../src/floorplan.js';
import {
  addSpace,
  addWindow,
  moveSpace,
  renameSpace,
  setRoom,
  setWindow,
  SIDES,
  switchSpace,
} from '../src/app/ops.js';

const read = (page) => page.evaluate(() => structuredClone(window.__roomggu.app.state));
const editor = (page) => page.getByRole('main', { name: '집 전체 평면도 편집기' });
const plan = (page) => editor(page).locator('canvas');

for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [320, 640],
]) {
  test(`${width}px에서 한 평면도로 방 추가·이름과 치수 편집·삭제·복원`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?model=off');
    await expect(plan(page)).toBeVisible();
    const initial = await read(page);
    const add = editor(page).getByRole('button', { name: '방 추가', exact: true });
    const edit = editor(page).getByRole('button', { name: '방 편집', exact: true });
    const remove = editor(page).getByRole('button', { name: '방 삭제', exact: true });
    for (const button of [add, edit, remove])
      expect((await button.boundingBox()).width).toBeGreaterThanOrEqual(44);
    await expect(add.getByText('추가', { exact: true })).toBeVisible();
    await expect(edit.getByText('편집', { exact: true })).toBeVisible();
    await expect(remove.getByText('삭제', { exact: true })).toBeVisible();
    await expect(remove).toBeDisabled();
    await add.click();
    const picker = editor(page).getByRole('group', { name: '방 추가', exact: true });
    await picker.getByLabel('붙일 위치').selectOption('right');
    await picker.locator('[data-add-type=bathroom]').click();
    const added = await read(page);
    expect(added.roomOrder).toHaveLength(2);
    expect(added.room.type).toBe('bathroom');
    expect(added.floorplan.positions[added.roomId].x).toBeCloseTo(
      (initial.room.w + added.room.w) / 2,
    );
    expect(connections([added, ...added.otherRooms], added.floorplan)).toHaveLength(1);
    const selectedRoom = editor(page).getByRole('button', { name: '선택한 방', exact: true });
    await pickSpace(selectedRoom, initial.roomId);
    expect((await read(page)).roomId).toBe(initial.roomId);
    await pickSpace(selectedRoom, added.roomId);
    await edit.click();
    const form = editor(page).getByRole('form', { name: '방 편집', exact: true });
    await form.getByLabel('방 이름').fill('조용한 작업실');
    await form.getByLabel('방 종류').selectOption('office');
    await form.getByLabel('가로 (m)', { exact: true }).fill('2.2');
    await form.getByLabel('세로 (m)', { exact: true }).fill('2.6');
    await form.getByRole('button', { name: '저장', exact: true }).click();
    const edited = await read(page);
    expect(edited).toMatchObject({
      name: '조용한 작업실',
      room: { type: 'office', w: 2.2, d: 2.6 },
    });
    await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
    expect(await read(page)).toEqual(added);
    await editor(page).getByRole('button', { name: '다시 실행', exact: true }).click();
    expect(await read(page)).toEqual(edited);
    await remove.click();
    const confirmation = editor(page).getByRole('group', { name: '방 삭제 확인' });
    await expect(confirmation.getByText('조용한 작업실을 삭제할까요?')).toBeVisible();
    await confirmation.getByRole('button', { name: '취소', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    expect(await read(page)).toEqual(edited);
    await remove.click();
    await confirmation.getByRole('button', { name: '삭제', exact: true }).click();
    await expect(editor(page).getByRole('button', { name: '선택한 방' })).toBeFocused();
    expect((await read(page)).roomOrder).toHaveLength(1);
    await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
    expect(await read(page)).toEqual(edited);
    expect(await plan(page).count()).toBe(1);
    await expect(page.locator('#chat-input')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    expect(errors).toEqual([]);
  });
}

test('이전 3D 저장본을 읽어도 집 전체 평면도에서만 편집하고 저장한다', async ({ page }) => {
  const old = { ...exampleState(), view: '3d', scope: 'room' };
  await page.addInitScript((state) => {
    if (!localStorage.getItem('room-ggu-v2'))
      localStorage.setItem('room-ggu-v2', JSON.stringify(state));
  }, old);
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  expect(await read(page)).toMatchObject({ scope: 'house', view: '2d', items: old.items });
  await page.reload();
  await expect(plan(page)).toBeVisible();
  expect(await plan(page).count()).toBe(1);
  // 3D는 둘러보기 단추로만 남고, 저장본이 3D였어도 평면도로 연다.
  const views = page.getByRole('banner').getByRole('group', { name: '보기 방식', exact: true });
  await expect(views.getByRole('button', { name: '2D', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#viewport-3d')).toBeHidden();
});

test('방 이름만 고치면 기존 종류를 유지하고 직접 고른 종류는 저장한다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const edit = editor(page).getByRole('button', { name: '방 편집', exact: true });
  const form = editor(page).getByRole('form', { name: '방 편집' });
  const type = form.getByLabel('방 종류');
  const save = form.getByRole('button', { name: '저장', exact: true });
  await edit.click();
  await expect(type).toHaveValue(before.room.type);
  await form.getByLabel('방 이름').fill('창가 방');
  await save.click();
  const renamed = await read(page);
  expect(renamed).toEqual({ ...before, name: '창가 방' });
  await edit.click();
  await type.selectOption('office');
  await save.click();
  expect(await read(page)).toMatchObject({ name: '창가 방', room: { type: 'office' } });
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  expect(await read(page)).toEqual(renamed);
});

test('이전 배치 파일의 소수점 셋째 자리 치수도 이름을 바꿀 때 보존한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const old = exampleState();
  old.version = 4;
  old.room.w = 4.125;
  await page.locator('#layout-file').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(old)),
  });
  await expect.poll(async () => (await read(page)).room.w).toBe(old.room.w);
  const imported = await read(page);
  await editor(page).getByRole('button', { name: '방 편집', exact: true }).click();
  const form = editor(page).getByRole('form', { name: '방 편집' });
  await form.getByLabel('방 이름').fill('창가 방');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  expect(await read(page)).toEqual({ ...imported, name: '창가 방' });
  await page.reload();
  await expect(plan(page)).toBeVisible();
  expect(await read(page)).toEqual({ ...imported, name: '창가 방' });
});

test('정밀한 창 위치가 담긴 이전 파일은 방을 돌려도 다시 열 수 있다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const legacy = freshState();
  legacy.version = 4;
  legacy.room.d = 4.1236;
  legacy.room.windows = [
    { id: 'wide-window', wall: 'right', offset: 0.05, width: 4.023, height: 1, sill: 0.9 },
  ];
  await page.locator('#layout-file').setInputFiles({
    name: 'precise-windows.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacy)),
  });
  await expect.poll(async () => (await read(page)).room.d).toBe(4.1236);
  const before = await read(page);
  const rotate = async () => {
    await editor(page).getByRole('button', { name: '방 편집', exact: true }).click();
    await editor(page).getByRole('button', { name: '선택한 방 90도 돌리기' }).click();
  };
  await rotate();
  const rotated = await read(page);
  expect(rotated.room.w).toBe(4.1236);
  await page.reload();
  await expect(plan(page)).toBeVisible();
  expect(await read(page)).toEqual(rotated);
  expect(rotated.room.windows[0]).toMatchObject({ wall: 'front', offset: 0.0506, width: 4.023 });
  for (let i = 0; i < 3; i++) await rotate();
  expect((await read(page)).room).toEqual(before.room);
});

test('가구 한도에서 배치와 복제에 실패해도 다시 실행이 남는다', async ({ page }) => {
  const state = freshState();
  const chair = makeItem('chair');
  state.items = [chair, ...Array.from({ length: 99 }, () => makeItem('rug'))];
  await page.addInitScript(
    (seed) => localStorage.setItem('room-ggu-v2', JSON.stringify(seed)),
    state,
  );
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const area = editor(page);
  await area.getByRole('button', { name: '방 편집', exact: true }).click();
  const form = area.getByRole('form', { name: '방 편집' });
  await form.getByLabel('방 이름').fill('다시 적용할 방 이름');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await area.getByRole('button', { name: '실행 취소', exact: true }).click();
  const before = await read(page);
  const redo = area.getByRole('button', { name: '다시 실행', exact: true });
  const chat = page.locator('#chat-input');
  await chat.fill('협탁 하나 놓아줘');
  await chat.press('Enter');
  const draft = () => page.evaluate(() => window.__roomggu.app.draft);
  const pending = await draft();
  expect(pending?.type).toBe('side');
  await page.locator('.draft-note').getByRole('button', { name: '놓기', exact: true }).click();
  await expect(page.locator('.msg.assistant').last()).toContainText('100개까지');
  expect(await read(page)).toEqual(before);
  expect(await draft()).toEqual(pending);
  await expect(redo).toBeEnabled();
  await page.evaluate((id) => window.__roomggu.store.select(id), chair.id);
  await area.getByRole('button', { name: '가구 복제', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('100개까지');
  expect(await read(page)).toEqual(before);
  await expect(redo).toBeEnabled();
  await redo.click();
  expect((await read(page)).name).toBe('다시 적용할 방 이름');
});

test('좌표 범위를 넘기는 크기 변경과 회전은 저장값 및 다시 실행을 보존한다', async ({ page }) => {
  const state = freshState();
  const original = state.roomId;
  const room = { ...makeRoom('studio'), w: 2, d: 4 };
  setRoom(state, room);
  state.floorplan.positions[original].x = 199.5;
  addSpace(state, 'studio', 'left', { room });
  switchSpace(state, original);
  await page.addInitScript((seed) => {
    if (!localStorage.getItem('room-ggu-v2'))
      localStorage.setItem('room-ggu-v2', JSON.stringify(seed));
  }, state);
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const area = editor(page);
  const edit = area.getByRole('button', { name: '방 편집', exact: true });
  const form = area.getByRole('form', { name: '방 편집' });
  const save = form.getByRole('button', { name: '저장', exact: true });
  const redo = area.getByRole('button', { name: '다시 실행', exact: true });
  const message = /공간 위치는 -200~200m/;
  await edit.click();
  await form.getByLabel('방 이름').fill('다시 적용할 이름');
  await save.click();
  await area.getByRole('button', { name: '실행 취소', exact: true }).click();
  await expect(redo).toBeEnabled();
  const before = await read(page);
  await edit.click();
  await form.getByLabel('가로 (m)', { exact: true }).fill('4');
  await save.click();
  await expect(form.getByRole('alert')).toContainText(message);
  expect(await read(page)).toEqual(before);
  await form.getByRole('button', { name: '취소', exact: true }).click();
  await edit.click();
  await form.getByRole('button', { name: '선택한 방 90도 돌리기' }).click();
  await expect(page.locator('#toast')).toContainText(message);
  await expect(form).toBeVisible();
  expect(await read(page)).toEqual(before);
  await page.keyboard.press('Escape');
  const chat = page.locator('#chat-input');
  for (const text of ['가로 4m로 바꿔줘', '이 방 돌려줘']) {
    await chat.fill(text);
    await chat.press('Enter');
    await expect(page.locator('.msg.assistant').last()).toContainText(message);
    expect(await read(page)).toEqual(before);
    await expect(redo).toBeEnabled();
  }
  await redo.click();
  await page.reload();
  await expect(plan(page)).toBeVisible();
  expect(await read(page)).toEqual({ ...before, name: '다시 적용할 이름' });
});

test('방 종류를 답하기 전에는 기다리고 새로고침 뒤에도 가구 요청이 이어진다', async ({ page }) => {
  const state = freshState();
  const bath = addSpace(state, 'bathroom', 'right');
  await page.addInitScript((seed) => {
    if (!localStorage.getItem('room-ggu-v2'))
      localStorage.setItem('room-ggu-v2', JSON.stringify(seed));
  }, state);
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const chat = page.locator('#chat-input');
  await chat.fill('화장실 오른쪽에 가로 3m 세로 2.5m 방 하나 추가해줘. 침대랑 책상도 넣어줘');
  await chat.press('Enter');
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText('어떤 공간을 추가할까요');
  await expect(page.locator('.draft-note')).toHaveCount(0);
  expect(await read(page)).toEqual(before);
  await page.reload();
  await expect(plan(page)).toBeVisible();
  await chat.fill('침실로 해줘');
  await chat.press('Enter');
  await expect(reply).toContainText('침대와 책상 초안을 준비했어요');
  await expect(reply).toContainText('나의 화장실 오른쪽에');
  const added = await read(page);
  expect(added.room).toMatchObject({ type: 'bedroom', w: 3, d: 2.5 });
  expect(added.roomOrder).toHaveLength(3);
  expect(
    connections(spaces(added), added.floorplan).some(
      ({ ids, opening }) => opening && ids.includes(bath) && ids.includes(added.roomId),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() => {
      const { app } = window.__roomggu;
      return [app.draft?.type, ...app.queue.map(({ type }) => type)];
    }),
  ).toEqual(['bed', 'desk']);
});

test('가구를 선택한 채 새 방과 같은 가구를 요청하면 새 방의 초안을 만든다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const bed = before.items.find(({ type }) => type === 'bed');
  const at = await page.evaluate((id) => window.__roomggu.anchor(id, { center: true }), bed.id);
  await page.mouse.click(at.x, at.y);
  await expect(page.getByRole('group', { name: '침대 도구' })).toBeVisible();
  const chat = page.locator('#chat-input');
  await chat.fill('내 방 오른쪽에 가로 3m 세로 2.5m 침실 추가해줘. 침대도 넣어줘');
  await chat.press('Enter');
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText('오른쪽에');
  await expect(reply).toContainText('침대 초안');
  const added = await read(page);
  expect(added.room).toMatchObject({ type: 'bedroom', w: 3, d: 2.5 });
  expect(added.otherRooms[0].items).toEqual(before.items);
  expect(added.items).toEqual([]);
});

test('방과 선택한 가구의 치수를 각각 반영하고 한 번에 되돌린다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const bed = before.items.find(({ type }) => type === 'bed');
  const at = await page.evaluate((id) => window.__roomggu.anchor(id, { center: true }), bed.id);
  await page.mouse.click(at.x, at.y);
  await expect(page.getByRole('group', { name: '침대 도구' })).toBeVisible();
  const chat = page.locator('#chat-input');
  await chat.fill('내 방 가로 4.5m로 바꿔줘. 침대 가로 120cm로 바꿔줘');
  await chat.press('Enter');
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText('가로 4.5m');
  const edited = await read(page);
  expect(edited.room.w).toBe(4.5);
  expect(edited.items.find(({ id }) => id === bed.id).dims[0]).toBe(120);
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  expect(await read(page)).toEqual(before);
});

test('방 이름을 한글로 조합하는 도중의 Esc는 편집 창을 닫지 않는다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const area = editor(page);
  const edit = area.getByRole('button', { name: '방 편집', exact: true });
  await edit.click();
  const form = area.getByRole('form', { name: '방 편집' });
  await form.getByLabel('방 이름').dispatchEvent('keydown', {
    key: 'Escape',
    isComposing: true,
  });
  await expect(form).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(edit).toBeFocused();
});

test('창문이 연결 문을 막으면 추가 메뉴가 그 벽을 빼고 상담은 빈 벽을 찾는다', async ({ page }) => {
  const state = freshState();
  const bath = state.roomId;
  setRoom(state, makeRoom('bathroom'));
  renameSpace(state, '기준 화장실');
  const window = addWindow(state, 'right');
  setWindow(state, window, { width: state.room.d - 0.1 });
  await page.addInitScript(
    (seed) => localStorage.setItem('room-ggu-v2', JSON.stringify(seed)),
    state,
  );
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  await editor(page).getByRole('button', { name: '방 추가', exact: true }).click();
  const picker = editor(page).getByRole('group', { name: '방 추가', exact: true });
  await expect(picker.locator('option[value=right]')).toHaveCount(0);
  await picker.getByRole('button', { name: '방 추가 닫기' }).click();
  const chat = page.locator('#chat-input');
  await chat.fill('화장실 오른쪽에 가로 3m 세로 2.5m 침실 추가해줘. 침대도 넣어줘');
  await chat.press('Enter');
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText('오른쪽에는 자리가 없어 다른 벽에 붙였어요');
  await expect(reply).toContainText('기준 화장실 왼쪽에');
  await expect(reply).toContainText('침대 초안');
  const added = await read(page);
  expect(added.room).toMatchObject({ type: 'bedroom', w: 3, d: 2.5 });
  expect(added.otherRooms.find(({ roomId }) => roomId === bath).room.windows).toEqual(
    state.room.windows,
  );
  const [link] = connections([added, ...added.otherRooms], added.floorplan);
  expect(link?.opening).toBeTruthy();
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  await chat.fill('서재를 추가해줘');
  await chat.press('Enter');
  await expect(reply).toContainText('기준 화장실 왼쪽에');
  expect((await read(page)).room.type).toBe('office');
});

test('25cm 단위 사이에 있는 좁은 자리에 요청한 벽을 따라 붙인다', async ({ page }) => {
  const state = freshState();
  const studio = state.roomId;
  const room = { ...makeRoom('studio'), w: 1.8, d: 1.8 };
  const top = addSpace(state, 'studio', 'right', { room });
  moveSpace(state, top, 2.9, -1.05, { snap: false });
  switchSpace(state, studio);
  const bottom = addSpace(state, 'studio', 'front', { room });
  moveSpace(state, bottom, 2.9, 1.85, { snap: false });
  switchSpace(state, studio);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(
    (seed) => localStorage.setItem('room-ggu-v2', JSON.stringify(seed)),
    state,
  );
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const chat = page.locator('#chat-input');
  await chat.fill('내 방 오른쪽에 가로 2m 세로 1m 침실 추가해줘');
  await chat.press('Enter');
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText(`${state.name} 오른쪽에`);
  const added = await read(page);
  expect(added.room).toMatchObject({ w: 2, d: 1, type: 'bedroom' });
  expect(added.floorplan.positions[added.roomId].x).toBe(3);
  expect(floorplanWarnings(spaces(added), added.floorplan).size).toBe(0);
  expect(
    connections(spaces(added), added.floorplan).some(
      ({ ids, opening }) => opening && ids.includes(studio) && ids.includes(added.roomId),
    ),
  ).toBe(true);
});

test('같은 벽에서 창문 사이에 문을 낼 수 있는 자리를 찾는다', async ({ page }) => {
  const state = freshState();
  const first = addWindow(state, 'right');
  setWindow(state, first, { offset: 0.05, width: 1.89 });
  const second = addWindow(state, 'right');
  setWindow(state, second, { offset: 2.8, width: 1.15 });
  await page.addInitScript(
    (seed) => localStorage.setItem('room-ggu-v2', JSON.stringify(seed)),
    state,
  );
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const chat = page.locator('#chat-input');
  await chat.fill('내 방 오른쪽에 가로 2m 세로 1m 침실 추가해줘');
  await chat.press('Enter');
  const added = await read(page);
  const [link] = connections(spaces(added), added.floorplan);
  expect(link?.opening).toBeTruthy();
  expect(link?.opening.x).toBe(2);
  const start = link.opening.z - link.opening.width / 2;
  const end = link.opening.z + link.opening.width / 2;
  expect(start).toBeGreaterThanOrEqual(-0.061);
  expect(end).toBeLessThanOrEqual(0.801);
  expect(start).toBeGreaterThanOrEqual(link.wall.start + DOOR.margin - 1e-6);
  expect(end).toBeLessThanOrEqual(link.wall.end - DOOR.margin + 1e-6);
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText(`${state.name} 오른쪽에`);
  await expect(reply).not.toContainText('오른쪽에는 자리가 없어');
});

test('현재 방 옆과 다른 화장실 옆에 말로 새 공간을 붙인다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const chat = page.locator('#chat-input');
  const say = async (text) => {
    await chat.fill(text);
    await chat.press('Enter');
  };
  const first = await read(page);
  await say('내 방 옆에 화장실 붙여줄래?');
  const bath = await read(page);
  expect(bath.roomOrder).toHaveLength(2);
  expect(bath.room.type).toBe('bathroom');
  expect(bath.otherRooms[0].room).toEqual(first.room);
  await pickSpace(
    editor(page).getByRole('button', { name: '선택한 방', exact: true }),
    first.roomId,
  );
  await say('화장실 오른쪽에 방 추가해달라');
  await expect(page.locator('.msg.assistant').last()).toContainText(
    '나의 화장실 오른쪽에 어떤 공간',
  );
  const pending = await read(page);
  expect(pending.roomOrder).toEqual(bath.roomOrder);
  await say('침실로 만들어줄래?');
  const added = await read(page);
  expect(added.roomOrder).toHaveLength(3);
  expect(added.room.type).toBe('bedroom');
  expect(added.floorplan.positions[added.roomId].x).toBeCloseTo(
    bath.floorplan.positions[bath.roomId].x + (bath.room.w + added.room.w) / 2,
  );
  expect(added.otherRooms.find((room) => room.roomId === bath.roomId).room).toEqual(bath.room);
  expect(await plan(page).count()).toBe(1);
});

test('지목한 화장실이 없으면 다른 방에 대신 붙이지 않는다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const chat = page.locator('#chat-input');
  await chat.fill('화장실 옆에 침실 추가해달라');
  await chat.press('Enter');
  await expect(page.locator('.msg.assistant').last()).toContainText('평면도에 화장실이 없어요');
  expect(await read(page)).toEqual(before);
});

test('기준 화장실 사방이 막혀 있으면 배치와 다시 실행을 지킨다', async ({ page }) => {
  const state = freshState();
  const bath = state.roomId;
  setRoom(state, makeRoom('bathroom'));
  renameSpace(state, '기준 화장실');
  let right;
  for (const side of Object.keys(SIDES)) {
    switchSpace(state, bath);
    const vertical = side === 'right' || side === 'left';
    const id = addSpace(state, 'studio', side, {
      room: { ...makeRoom('studio'), w: vertical ? 4 : 1.8, d: vertical ? 2.2 : 4 },
    });
    if (side === 'right') right = id;
  }
  await page.addInitScript(
    (seed) => localStorage.setItem('room-ggu-v2', JSON.stringify(seed)),
    state,
  );
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const area = editor(page);
  await area.getByRole('button', { name: '방 편집', exact: true }).click();
  const form = area.getByRole('form', { name: '방 편집' });
  await form.getByLabel('방 이름').fill('새 원룸 이름');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await area.getByRole('button', { name: '실행 취소', exact: true }).click();
  const before = await read(page);
  const redo = area.getByRole('button', { name: '다시 실행', exact: true });
  await expect(redo).toBeEnabled();
  const chat = page.locator('#chat-input');
  await chat.fill('화장실 옆에 침실 추가해줘');
  await chat.press('Enter');
  const reply = page.locator('.msg.assistant').last();
  await expect(reply).toContainText('기준 화장실 둘레에 침실을 붙일 자리가 없어요');
  await expect(reply.locator('[data-surface]')).toHaveCount(0);
  expect(await read(page)).toEqual(before);
  await pickSpace(area.getByRole('button', { name: '선택한 방', exact: true }), bath);
  const selected = await read(page);
  await chat.fill('침실을 추가해줘');
  await chat.press('Enter');
  await expect(reply).toContainText('기준 화장실 둘레에 침실을 붙일 자리가 없어요');
  expect(await read(page)).toEqual(selected);
  await page.evaluate(() => window.__roomggu.store.openTool('spaces'));
  await page.locator('.new-space').getByRole('button', { name: '침실', exact: true }).click();
  await expect(page.locator('#toast')).toContainText(
    '기준 화장실 둘레에 침실을 붙일 자리가 없어요',
  );
  expect(await read(page)).toEqual(selected);
  await redo.click();
  expect((await read(page)).name).toBe('새 원룸 이름');
  await pickSpace(area.getByRole('button', { name: '선택한 방', exact: true }), right);
  await area.getByRole('button', { name: '방 삭제', exact: true }).click();
  await area
    .getByRole('group', { name: '방 삭제 확인' })
    .getByRole('button', { name: '삭제', exact: true })
    .click();
  await chat.fill('화장실 왼쪽에 침실 추가해줘');
  await chat.press('Enter');
  await expect(reply).toContainText('왼쪽에는 자리가 없어 다른 벽에 붙였어요');
  await expect(reply).toContainText('기준 화장실 오른쪽에');
  const added = await read(page);
  expect(added.room.type).toBe('bedroom');
  const link = connections([added, ...added.otherRooms], added.floorplan).find(
    ({ ids }) => ids.includes(bath) && ids.includes(added.roomId),
  );
  expect(link?.opening).toBeTruthy();
});

test('화장실이 여럿이면 기준을 고르고 새로고침 뒤 방 종류에 답한다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const home = await read(page);
  const second = await page.evaluate((id) => {
    const { app, store } = window.__roomggu;
    store.addSpace('bathroom', { side: 'right' });
    store.switchSpace(id);
    store.addSpace('bathroom', { side: 'left' });
    const bath = app.state.roomId;
    store.switchSpace(id);
    return bath;
  }, home.roomId);
  const before = await read(page);
  const chat = page.locator('#chat-input');
  await chat.fill('화장실 왼쪽에 가로 3m 세로 2.5m짜리 방 추가해달라');
  await chat.press('Enter');
  const last = page.locator('.msg.assistant').last();
  await expect(last).toContainText('어느 화장실');
  expect(await read(page)).toEqual(before);
  await last.getByRole('button', { name: '나의 화장실 2', exact: true }).click();
  await expect(last).toContainText('나의 화장실 2 왼쪽에 어떤 공간');
  await page.reload();
  await expect(plan(page)).toBeVisible();
  await chat.fill('침실로 해줘');
  await chat.press('Enter');
  const after = await read(page);
  expect(after.roomOrder).toHaveLength(before.roomOrder.length + 1);
  expect(after.room).toMatchObject({ type: 'bedroom', w: 3, d: 2.5 });
  expect(after.floorplan.positions[after.roomId].x).toBeCloseTo(
    before.floorplan.positions[second].x - (1.8 + after.room.w) / 2,
  );
  await chat.fill('나의 화장실 2 위쪽에 가로 2m 서재 추가해줘');
  await chat.press('Enter');
  const named = await read(page);
  expect(named.roomOrder).toHaveLength(after.roomOrder.length + 1);
  expect(named.room).toMatchObject({ type: 'office', w: 2 });
  expect(named.floorplan.positions[named.roomId].z).toBeCloseTo(
    before.floorplan.positions[second].z - (2.2 + named.room.d) / 2,
  );
});

test('기준 방을 고르기 전에 말한 종류, 방향과 치수를 기억한다', async ({ page }) => {
  const seed = freshState();
  const home = seed.roomId;
  addSpace(seed, 'bathroom', 'right');
  switchSpace(seed, home);
  addSpace(seed, 'bathroom', 'left');
  const anchor = seed.roomId;
  switchSpace(seed, home);
  await page.addInitScript((state) => {
    if (!localStorage.getItem('room-ggu-v2'))
      localStorage.setItem('room-ggu-v2', JSON.stringify(state));
  }, seed);
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const chat = page.locator('#chat-input');
  const reply = page.locator('.msg.assistant').last();
  const send = async (text) => {
    await chat.fill(text);
    await chat.press('Enter');
  };
  await send('화장실 왼쪽에 가로 3m 세로 2.5m인 방 하나 추가해줘');
  await expect(reply).toContainText('어느 화장실');
  await send('침실로 하고 가로 3.2m로 해줘');
  await expect(reply).toContainText('기준으로 삼을 방을 골라 주세요');
  await send('위쪽으로 해줘');
  await send('세 번째로 해줘');
  await expect(reply).toContainText('그 번호의 방이 없어요');
  expect(await read(page)).toEqual(before);
  await page.reload();
  await expect(plan(page)).toBeVisible();
  await send('두 번째로 해줘');
  await expect(reply).toContainText('나의 화장실 2 위쪽에');
  const after = await read(page);
  expect(after.roomOrder).toHaveLength(4);
  expect(after.room).toMatchObject({ type: 'bedroom', w: 3.2, d: 2.5 });
  expect(after.floorplan.positions[after.roomId].z).toBeCloseTo(
    after.floorplan.positions[anchor].z - (2.2 + after.room.d) / 2,
  );
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  await send('화장실 왼쪽에 침실 추가해줘');
  await expect(reply).toContainText('어느 화장실');
  await send('침실 말고 베란다로 해줘');
  await expect(reply).toContainText('베란다는 아직 만들 수 있는 공간 종류에 없어요');
  await page.reload();
  await expect(plan(page)).toBeVisible();
  await send('두 번째로 해줘');
  await expect(reply).toContainText('추가할 다른 공간을 골라 주세요');
  expect(await read(page)).toEqual(before);
  await send('서재로 해줘');
  expect((await read(page)).room.type).toBe('office');
});

test('겹친 가구를 누르면 위에 보이는 가구를 고른다', async ({ page }) => {
  const seed = freshState();
  const bottom = makeItem('desk');
  const top = { ...makeItem('chair'), x: bottom.x, z: bottom.z };
  seed.items = [bottom, top];
  await page.addInitScript(
    (state) => localStorage.setItem('room-ggu-v2', JSON.stringify(state)),
    seed,
  );
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const at = await page.evaluate((id) => window.__roomggu.anchor(id, { center: true }), top.id);
  await page.mouse.click(at.x, at.y);
  await expect(editor(page).getByRole('group', { name: `${top.name} 도구` })).toBeVisible();
});

test('평면도가 포인터 캡처를 잃으면 이동 중 상태를 취소한다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const item = before.items.find((item) => item.type === 'bed');
  const at = await page.evaluate((id) => {
    const { app, anchor } = window.__roomggu;
    const canvas = app.scenes.house.canvas;
    canvas.addEventListener(
      'pointerdown',
      ({ pointerId }) => {
        canvas.dataset.pointerId = pointerId;
      },
      { once: true },
    );
    return anchor(id, { center: true });
  }, item.id);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y, { steps: 3 });
  expect((await read(page)).items.find((i) => i.id === item.id).x).not.toBe(item.x);
  await plan(page).evaluate((canvas) =>
    canvas.releasePointerCapture(Number(canvas.dataset.pointerId)),
  );
  await page.mouse.move(at.x + 55, at.y);
  expect(await read(page)).toEqual(before);
  await page.mouse.up();
  await expect(editor(page).getByRole('button', { name: '실행 취소', exact: true })).toBeDisabled();
});

test('평면도 드래그 중 Esc를 누르면 놓기 전의 이동도 취소한다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const bed = before.items.find((item) => item.type === 'bed');
  const at = await page.evaluate((id) => window.__roomggu.anchor(id, { center: true }), bed.id);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y, { steps: 4 });
  expect((await read(page)).items).not.toEqual(before.items);
  await page.keyboard.press('Escape');
  await page.mouse.move(at.x + 70, at.y);
  await page.mouse.up();
  expect(await read(page)).toEqual(before);
  await expect(editor(page).getByRole('button', { name: '실행 취소', exact: true })).toBeDisabled();
});

test('가구 드래그를 되돌려도 중간에 바꾼 격자 보기는 유지한다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  const bed = before.items.find((item) => item.type === 'bed');
  const at = await page.evaluate((id) => window.__roomggu.anchor(id, { center: true }), bed.id);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y, { steps: 4 });
  await page.evaluate(() => window.__roomggu.store.toggle('grid'));
  await page.mouse.up();
  expect((await read(page)).items).not.toEqual(before.items);
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  expect(await read(page)).toEqual({ ...before, grid: !before.grid });
});

test('방 이름의 실행 취소와 다시 실행에서 현재 이름을 안내한다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const before = await read(page);
  await editor(page).getByRole('button', { name: '방 편집', exact: true }).click();
  const form = editor(page).getByRole('form', { name: '방 편집', exact: true });
  await form.getByLabel('방 이름').fill('새로운 이름');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  await expect(page.locator('#toast')).toContainText(`방 이름을 ‘${before.name}’으로 바꿨어요`);
  await editor(page).getByRole('button', { name: '다시 실행', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('방 이름을 ‘새로운 이름’으로 바꿨어요');
});

test('방 유형을 바꿔 설비가 없어지면 그 설비의 선택과 방향키 대상도 사라진다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  await page.evaluate(() => {
    const { app, store } = window.__roomggu;
    store.addSpace('bathroom', { side: 'right' });
    store.select(app.state.items.find((item) => item.type === 'toilet').id);
  });
  const before = await read(page);
  const bar = editor(page).getByRole('group', { name: '변기 도구' });
  await expect(bar).toBeVisible();
  await editor(page).getByRole('button', { name: '방 편집', exact: true }).click();
  const form = editor(page).getByRole('form', { name: '방 편집', exact: true });
  await form.getByLabel('방 종류').selectOption('office');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(bar).toHaveCount(0);
  await plan(page).focus();
  await page.keyboard.press('ArrowRight');
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => window.__roomggu.app.selected)).toBeNull();
  expect((await read(page)).items).toHaveLength(0);
  await editor(page).getByRole('button', { name: '실행 취소', exact: true }).click();
  expect(await read(page)).toEqual(before);
});

test('삭제 확인에서 추가를 열고 취소하면 팝업과 배치가 남지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  await page.evaluate(() => window.__roomggu.store.addSpace('bathroom', { side: 'right' }));
  const before = await read(page);
  const area = editor(page);
  const remove = area.getByRole('button', { name: '방 삭제', exact: true });
  const add = area.getByRole('button', { name: '방 추가', exact: true });
  await remove.click();
  const confirm = area.getByRole('group', { name: '방 삭제 확인' });
  await expect(confirm).toBeVisible();
  await add.click();
  const picker = area.getByRole('group', { name: '방 추가', exact: true });
  await expect(picker).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(add).toBeFocused();
  await add.click();
  await picker.locator('[data-add-type=bathroom]').focus();
  expect(await page.evaluate(() => window.__roomggu.app.view.ghostRoom)).not.toBeNull();
  await picker.getByRole('button', { name: '방 추가 닫기' }).click();
  await expect(picker).toHaveCount(0);
  await expect(add).toBeFocused();
  expect(await page.evaluate(() => window.__roomggu.app.view.ghostRoom)).toBeNull();
  expect(await read(page)).toEqual(before);
});

test('키보드로 방 종류 목록을 벗어나면 점선 미리보기가 사라진다', async ({ page }) => {
  await page.goto('/?model=off');
  await expect(plan(page)).toBeVisible();
  const area = editor(page);
  await area.getByRole('button', { name: '방 추가', exact: true }).click();
  const picker = area.getByRole('group', { name: '방 추가', exact: true });
  await picker.getByLabel('붙일 위치').press('Tab');
  await expect(picker.locator('[data-add-type]').first()).toBeFocused();
  const readPreview = () => page.evaluate(() => window.__roomggu.app.view.ghostRoom);
  expect(await readPreview()).not.toBeNull();
  await page.keyboard.press('Shift+Tab');
  await expect(picker.getByLabel('붙일 위치')).toBeFocused();
  expect(await readPreview()).toBeNull();
});

for (const { names, answer } of [
  { names: ['서재', '작은 서재'] },
  { names: ['별채', '별채'], answer: '2번' },
]) {
  test(`기준 방의 이름 일부가 겹쳐도 요청한 방과 벽에 붙인다 (${names.join(', ')})`, async ({
    page,
  }) => {
    const state = freshState();
    const first = state.roomId;
    renameSpace(state, names[0]);
    const second = addSpace(state, 'office', 'left');
    renameSpace(state, names[1]);
    switchSpace(state, first);
    await page.addInitScript((seed) => {
      if (!localStorage.getItem('room-ggu-v2'))
        localStorage.setItem('room-ggu-v2', JSON.stringify(seed));
    }, state);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?model=off');
    await expect(plan(page)).toBeVisible();
    const say = async (text) => {
      await page.locator('#chat-input').fill(text);
      await page.locator('#chat-input').press('Enter');
    };
    const reply = page.locator('.msg.assistant').last();
    await say(`${names[1]} 위쪽에 가로 2m 세로 2.5m 침실 추가해줘`);
    if (answer) {
      await expect(reply).toContainText('어느 별채 옆에 붙일까요');
      await expect(reply.getByRole('button', { name: '2번 별채' })).toBeVisible();
      expect((await read(page)).roomOrder).toHaveLength(2);
      await page.reload();
      await page.waitForFunction(() => window.__roomggu?.ready());
      await say(answer);
    }
    await expect(reply).toContainText(`${names[1]} 위쪽에 나의 침실을 붙였어요`);
    const added = await read(page);
    const connected = connections(spaces(added), added.floorplan).filter(({ ids }) =>
      ids.includes(added.roomId),
    );
    expect(connected.some(({ ids, opening }) => ids.includes(second) && !!opening)).toBe(true);
    expect(added.floorplan.positions[added.roomId].z).toBeCloseTo(
      state.floorplan.positions[second].z - (state.otherRooms[0].room.d + added.room.d) / 2,
    );
  });
}

for (const [width, height] of [
  [1440, 900],
  [320, 640],
]) {
  test(`${width}px에서 새로 시작은 한 번 더 묻고 방, 가구, 대화, 되돌리기 기록을 모두 비운다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?model=off');
    await page.waitForFunction(() => window.__roomggu?.ready());
    await page.locator('#chat-input').fill('침대 하나');
    await page.locator('#chat-input').press('Enter');
    await expect(page.locator('.msg.assistant').last()).toContainText('침대');
    const before = await read(page);
    const more = page.getByRole('button', { name: '파일과 설정', exact: true });
    // 취소하면 아무것도 지우지 않는다.
    await more.click();
    await page.locator('#start-over').click();
    const ask = page.getByRole('group', { name: '새로 시작 확인' });
    await expect(ask.getByRole('button', { name: '취소', exact: true })).toBeFocused();
    await ask.getByRole('button', { name: '취소', exact: true }).click();
    await expect(page.locator('#start-over')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await read(page)).toEqual(before);
    // 확인하면 빈 방 하나로 시작한다.
    await more.click();
    await page.locator('#start-over').click();
    await page.locator('[data-start-over-confirm]').click();
    const after = await read(page);
    expect(after.items).toEqual([]);
    expect(after.otherRooms).toEqual([]);
    expect(after.roomId).not.toBe(before.roomId);
    const app = await page.evaluate(() => {
      const a = window.__roomggu.app;
      return { thread: a.thread.length, history: a.history.length, draft: a.draft };
    });
    expect(app).toEqual({ thread: 0, history: 0, draft: null });
    await expect(page.locator('#undo')).toBeDisabled();
    // 새로고침해도 빈 방이 남는다.
    await page.reload();
    await page.waitForFunction(() => window.__roomggu?.ready());
    expect((await read(page)).roomId).toBe(after.roomId);
    expect(errors).toEqual([]);
  });
}

test('3D로 보는 중에 이미지로 저장하면 3D 장면을 저장한다', async ({ page }) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.locator('[data-view="3d"]').click();
  await expect(page.locator('#viewport-3d canvas')).toBeVisible();
  await page.getByRole('button', { name: '파일과 설정', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.locator('#png').click();
  expect((await download).suggestedFilename().normalize('NFC')).toBe('집 전체-3D.png');
});

test('3D에서 이 방을 고르면 가구를 끌어 옮기고 되돌리며 창문은 모서리 넷으로 조절한다', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => window.__roomggu.store.addWindow('back'));
  // 공간이 하나면 3D를 켜자마자 그 방을 편집하고, 선택 칸에 집 전체가 없다.
  await page.locator('[data-view="3d"]').click();
  await page.getByRole('button', { name: '3D로 볼 공간', exact: true }).click();
  await expect(page.locator('[data-room-option="house"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('[data-view="2d"]').click();
  const before0 = await read(page);
  await page.evaluate(() => window.__roomggu.store.addSpace('bathroom', { side: 'right' }));
  await page.evaluate(
    (id) => window.__roomggu.store.switchSpace(id),
    (await read(page)).roomOrder[0],
  );
  await page.locator('[data-view="3d"]').click();
  await expect(page.getByRole('button', { name: '3D로 볼 공간', exact: true })).toHaveAttribute(
    'data-value',
    'house',
  );
  await pickSpace(
    page.getByRole('button', { name: '3D로 볼 공간', exact: true }),
    before0.roomOrder[0],
  );
  await page.waitForTimeout(800);
  const before = await read(page);
  const bed = before.items.find((item) => item.type === 'bed');
  const at = await page.evaluate(
    (id) => window.__roomggu.app.scenes.three.anchor(id, { center: true }),
    bed.id,
  );
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 40, at.y + 60, { steps: 8 });
  await page.mouse.up();
  const moved = (await read(page)).items.find((item) => item.id === bed.id);
  expect(Math.hypot(moved.x - bed.x, moved.z - bed.z)).toBeGreaterThan(0.2);
  await expect(page.locator('.object-bar')).toBeVisible();
  await page.locator('#undo').click();
  expect((await read(page)).items.find((item) => item.id === bed.id)).toMatchObject({
    x: bed.x,
    z: bed.z,
  });
  await page.locator('[data-window-pane]').first().focus();
  await expect(page.locator('[data-window-handle]')).toHaveCount(4);
  // 창문도 막대의 휴지통으로 빼고 실행 취소로 되돌린다.
  await page.locator('[data-window-remove]').click();
  expect((await read(page)).room.windows).toHaveLength(0);
  await page.locator('#undo').click();
  expect((await read(page)).room.windows).toHaveLength(1);
  // 집 전체로 돌아가면 둘러보기만 하고 가구 막대와 창문 손잡이를 숨긴다.
  await pickSpace(page.getByRole('button', { name: '3D로 볼 공간', exact: true }), 'house');
  await expect(page.locator('[data-window-pane]')).toHaveCount(0);
  await expect(page.locator('.object-bar')).toHaveCount(0);
  expect(errors).toEqual([]);
});
