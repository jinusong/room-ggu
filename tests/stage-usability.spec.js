import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 60_000 });
const state = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__roomggu.app.state)));
const boot = async (page) => {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
};
const pickBed = async (page, name) => {
  const p = await page.evaluate((name) => {
    const { app, anchor } = window.__roomggu;
    const item = app.state.items.find((a) => a.type === 'bed');
    if (name) item.name = name;
    return anchor(item.id, { center: true });
  }, name);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('#selection-tools')).toBeVisible();
};
const checkInside = async (locator, box) => {
  const b = await locator.boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(box.x - 1);
  expect(b.y).toBeGreaterThanOrEqual(box.y - 1);
  expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
  expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 1);
};
async function start16(page) {
  await page.getByRole('banner').getByRole('button', { name: '새 구조로 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '어떻게 시작할까요?' });
  await dialog.getByRole('radio', { name: /^16형/ }).click();
  await dialog.getByRole('button', { name: '이 구조로 시작' }).click();
  await expect(dialog).toHaveCount(0);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 900, height: 720 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`${viewport.width}px 긴 가구 이름에서도 마우스로 회전·삭제·복구한다`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await boot(page);
    await pickBed(page, '실측해서 가져갈 아주 긴 이름의 퀸 사이즈 침대');
    const bar = page.locator('#selection-tools');
    await expect(bar).toContainText('150 × 200 × 55cm');
    await expect(bar.locator('.object-name')).toBeVisible();
    await expect(bar.locator('.object-name small')).toBeVisible();
    const stage = await page.locator('.stage').boundingBox();
    await checkInside(bar, stage);
    for (const name of ['크기 바꾸기', '색 바꾸기', '90도 회전', '가구 복제', '가구 삭제']) {
      const button = bar.getByRole('button', { name, exact: true });
      await expect(button.locator('span')).not.toBeEmpty();
      const b = await button.boundingBox();
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    const footer = await page.locator('.stage-bottom').boundingBox();
    const tools = await bar.boundingBox();
    expect(tools.y + tools.height).toBeLessThanOrEqual(footer.y - 4);
    const before = await state(page);
    await bar.getByRole('button', { name: '90도 회전', exact: true }).click();
    expect((await state(page)).items.find((a) => a.type === 'bed').angle).not.toBe(
      before.items.find((a) => a.type === 'bed').angle,
    );
    await page.getByRole('button', { name: '실행 취소', exact: true }).click();
    expect((await state(page)).items.find((a) => a.type === 'bed').angle).toBe(
      before.items.find((a) => a.type === 'bed').angle,
    );
    await pickBed(page);
    await bar.getByRole('button', { name: '가구 삭제', exact: true }).click();
    expect((await state(page)).items.some((a) => a.type === 'bed')).toBe(false);
    await page.getByRole('button', { name: '실행 취소', exact: true }).click();
    expect((await state(page)).items.some((a) => a.type === 'bed')).toBe(true);
    await expect(page.locator('#chat-input')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    if (viewport.width >= 900) {
      const walk = page.getByRole('button', { name: '1인칭으로 걷기', exact: true });
      await checkInside(walk, await page.locator('.stage-top').boundingBox());
      expect(await walk.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    }
  });
}

test('긴 방 이름 전체를 메뉴에서 읽고 방을 삭제·복구하며 편집 오류를 고친다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await boot(page);
  await start16(page);
  const name = '내가 직접 재어 본 우리집 아주아주 긴 이름의 거실과 작업실';
  await page.getByRole('button', { name: '방 편집', exact: true }).click();
  await page.getByRole('textbox', { name: '방 이름', exact: true }).fill(name);
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('button', { name: '선택한 방', exact: true }).click();
  const option = page.getByRole('menuitemcheckbox', { name: new RegExp(name) });
  await expect(option).toBeVisible();
  expect(
    await option.locator('.space-option-name').evaluate((e) => e.scrollHeight - e.clientHeight),
  ).toBe(0);
  expect((await option.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await option.click();
  await page.getByRole('button', { name: '방 편집', exact: true }).click();
  const width = page.getByRole('spinbutton', { name: '가로 (m)', exact: true });
  await width.fill('0');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('form', { name: '방 편집' })).toBeVisible();
  await width.fill('3.4');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  const before = await state(page);
  await page.getByRole('button', { name: '방 삭제', exact: true }).click();
  const confirm = page.getByRole('group', { name: '방 삭제 확인' });
  await expect(confirm).toContainText('실행 취소');
  await confirm.getByRole('button', { name: '삭제', exact: true }).click();
  expect((await state(page)).otherRooms.length).toBe(before.otherRooms.length - 1);
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  expect((await state(page)).name).toBe(name);
});

test('파일 메뉴는 저장부터 시작하고 JSON 다운로드·불러오기·키보드 닫기를 지원한다', async ({
  page,
}) => {
  await boot(page);
  const trigger = page.getByRole('button', { name: '파일과 설정', exact: true });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#export')).toBeFocused();
  const download = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.json$/);
  const savedName = (await state(page)).name;
  await page.getByRole('button', { name: '방 편집', exact: true }).click();
  await page.getByRole('textbox', { name: '방 이름', exact: true }).fill('불러오기 전 임시 이름');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await trigger.click();
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#import').click();
  await (await chooser).setFiles(await file.path());
  await expect.poll(async () => (await state(page)).name).toBe(savedName);
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  expect((await state(page)).name).toBe('불러오기 전 임시 이름');
  await expect(page.locator('#chat-input')).toBeVisible();
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: '사용 방법', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#start-over')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: '새로 시작 확인' })).toBeVisible();
  await page.getByRole('button', { name: '취소', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('3D 집 전체에서 두 번 누르지 않고 방 편집·카메라 확대 축소를 찾는다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await boot(page);
  await start16(page);
  await page.getByRole('banner').getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForFunction(() => !!window.__roomggu.app.scenes.three);
  const edit = page.getByRole('button', { name: /3D로 편집$/ });
  await expect(edit).toHaveText('방 편집');
  await edit.click();
  expect(await page.evaluate(() => window.__roomggu.app.view.threeRoom)).toBe(true);
  await page.getByRole('button', { name: '확대', exact: true }).click();
  await page.getByRole('button', { name: '축소', exact: true }).click();
  await page.getByRole('button', { name: '집 전체를 화면에 맞추기', exact: true }).click();
  await page.getByRole('button', { name: '3D로 볼 공간', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: /집 전체/ }).click();
  expect(await page.evaluate(() => window.__roomggu.app.view.threeRoom)).toBe(false);
});

test('창문 도구의 이름 있는 버튼으로 치수 입력·삭제·복구를 마친다', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await boot(page);
  await page.getByRole('button', { name: '방 편집', exact: true }).click();
  await page.getByRole('button', { name: '창문 설정', exact: true }).click();
  await page
    .locator('[data-surface=windows]')
    .getByRole('button', { name: '창문 추가', exact: true })
    .click();
  const pane = page.getByRole('button', { name: '창문 1 선택 및 이동', exact: true });
  await pane.focus();
  const bar = page.getByRole('group', { name: '창문 1 도구', exact: true });
  await expect(bar.getByRole('button', { name: '창문 치수 직접 입력' })).toHaveText('치수');
  await expect(bar.getByRole('button', { name: '창문 삭제' })).toHaveText('삭제');
  await checkInside(bar, await page.locator('.stage').boundingBox());
  await bar.getByRole('button', { name: '창문 치수 직접 입력' }).click();
  await expect(page.locator('[data-surface=windows]').last()).toBeVisible();
  await pane.focus();
  await bar.getByRole('button', { name: '창문 삭제', exact: true }).click();
  expect((await state(page)).room.windows.length).toBe(0);
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  expect((await state(page)).room.windows.length).toBe(1);
});
