import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.describe.configure({ timeout: 90_000 });

async function openRoom(page) {
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
}
const layout = (page) => page.evaluate(() => JSON.stringify(window.__roomggu.app.state));
async function walk(page) {
  await openRoom(page);
  await page.locator('#walk-start').click();
  await page.waitForFunction(() => window.__roomggu.app.scenes.three?.walkMode?.ready);
  await expect(page.locator('.walk-status')).toContainText('1인칭');
}
async function recordingOptions(page) {
  await page.locator('#walk-tools').click();
  await page.getByRole('button', { name: '동선 영상 녹화', exact: false }).click();
  await expect(page.getByRole('dialog', { name: '동선 영상 녹화' })).toBeVisible();
}

test('파일 메뉴에서 녹화 방법만 열고 취소하면 녹화 없이 걷기를 이어 간다', async ({ page }) => {
  await openRoom(page);
  await page.getByRole('button', { name: '파일과 설정' }).click();
  await page.getByRole('menuitem', { name: '동선 영상 녹화' }).click();
  const setup = page.getByRole('dialog', { name: '동선 영상 녹화' });
  await expect(setup).toBeVisible();
  await expect(page.locator('#walk-record')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(setup).toHaveCount(0);
  await expect(page.locator('.walk-status')).toContainText('1인칭');
  await expect(page.locator('#walk-record')).toHaveCount(0);
});

async function download(page, button) {
  const pending = page.waitForEvent('download');
  await button.click();
  const file = await pending;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

test('집 전체 GLB에 벽과 방별 가구를 각각 저장하고 편집기 배치를 그대로 둔다', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  await openRoom(page);
  const state = await layout(page);
  const room = JSON.parse(state);
  await page.getByRole('button', { name: '파일과 설정' }).click();
  const { name, bytes } = await download(
    page,
    page.getByRole('menuitem', { name: /집 전체 3D 모델 저장/ }),
  );
  expect(name).toMatch(/\.glb$/);
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const model = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const names = model.nodes.map((n) => n.name);
  expect(names).toContain(room.name + ' 벽');
  expect(names).toContain(room.name + ' 바닥');
  expect(model.images.length).toBeGreaterThan(0);
  const group = model.nodes.find((n) => n.name === room.name + ' 가구');
  expect(group.children.map((i) => model.nodes[i].name)).toEqual(room.items.map((i) => i.name));
  expect(model.nodes.some((n) => n.extras)).toBe(false);
  expect(
    model.meshes.every((m) => m.primitives.every((p) => p.mode === undefined || p.mode === 4)),
  ).toBe(true);
  expect(await layout(page)).toBe(state);
});

test('직접 녹화 중 시점을 바꾸고 무음 영상을 미리 본 뒤 저장한다', async ({ page }) => {
  await walk(page);
  const state = await layout(page);
  const record = page.locator('#walk-record');
  await expect(record).toHaveCount(0);
  await recordingOptions(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#walk-tools')).toBeFocused();
  await page.keyboard.press('Control+m');
  await expect(record).toHaveCount(0);
  await page.keyboard.press('m');
  await expect(record).toContainText('녹화 끝내기');
  await page.keyboard.press('b');
  await expect(page.locator('.walk-bar')).toHaveCount(0);
  await page.keyboard.press('v');
  await expect(page.locator('.walk-status')).toContainText('3인칭');
  await page.keyboard.press('q');
  await expect(page.locator('.walk-status')).toContainText('옆걸음');
  await expect(record).toContainText(/00:0[1-9]/, { timeout: 15000 });
  await page.keyboard.press('m');
  const dialog = page.getByRole('dialog', { name: '걸어 본 동선' });
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('.film-review video')?.videoWidth > 0);
  await page.keyboard.press('v');
  await expect(page.locator('.walk-status')).toContainText('3인칭');
  const { name, bytes } = await download(page, dialog.getByRole('link', { name: /영상 저장/ }));
  expect(name).toMatch(/\.(mp4|webm)$/);
  expect(bytes.length).toBeGreaterThan(500);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#walk-tools')).toBeFocused();
  await page.keyboard.press('v');
  await expect(page.locator('.walk-status')).toContainText('1인칭');
  expect(await layout(page)).toBe(state);
});

test('3인칭 제자리 한 바퀴는 카메라만 돌리고 스스로 끝난다', async ({ page }) => {
  await walk(page);
  await page.keyboard.press('v');
  await expect(page.locator('.walk-status')).toContainText('3인칭');
  const pose = () =>
    page.evaluate(() => {
      const s = window.__roomggu.app.scenes.three;
      const { pos, body, yaw } = s.walkMode;
      return { pos, body, yaw, angle: s.camera.rotation.y };
    });
  const before = await pose();
  await recordingOptions(page);
  // 입력 처리가 느려도 원래 각도로 돌아오기 전에 녹화 중인 프레임에서 회전을 확인한다.
  await Promise.all([
    page.waitForFunction(
      (angle) => {
        const scene = window.__roomggu.app.scenes.three;
        return scene.walkMode?.film?.auto && Math.abs(scene.camera.rotation.y - angle) > 0.1;
      },
      before.angle,
      { timeout: 30000 },
    ),
    page.getByRole('button', { name: /제자리 한 바퀴/ }).click(),
  ]);
  await expect(page.locator('#walk-record')).toContainText('00:12');
  await page.keyboard.press('v');
  await page.keyboard.press('q');
  await page.keyboard.press('w');
  await expect(page.getByRole('dialog', { name: '제자리 한 바퀴' })).toBeVisible({
    timeout: 30000,
  });
  expect(await pose()).toEqual(before);
  await page.getByRole('button', { name: '미리보기 닫기' }).click();
  await expect(page.locator('.walk-status')).toContainText('3인칭');
});

test('녹화 미지원 환경에서도 걷기와 시점 전환은 계속된다', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'MediaRecorder', { value: undefined }),
  );
  await walk(page);
  await page.keyboard.press('m');
  await expect(page.locator('.walk-note')).toContainText('영상을 녹화할 수 없어요');
  await page.keyboard.press('v');
  await expect(page.locator('.walk-status')).toContainText('3인칭');
});

test('평면도에서 걷다가 녹화 중 나가면 영상을 확인한 뒤 2D 편집을 이어 간다', async ({ page }) => {
  await walk(page);
  await recordingOptions(page);
  await page.getByRole('button', { name: /직접 걸으며/ }).click();
  await expect(page.locator('#walk-record')).toContainText(/00:0[1-9]/, { timeout: 15000 });
  await page.getByRole('button', { name: '1인칭 나가기' }).click();
  await expect(page.getByRole('dialog', { name: '걸어 본 동선' })).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.film-review')).toHaveCount(0);
  expect(await page.evaluate(() => window.__roomggu.app.scenes.three.walkMode)).toBeNull();
  await expect(page.locator('#viewport-house')).toBeVisible();
  await expect(page.locator('#walk-start')).toBeFocused();
  await page.keyboard.press('m');
  await expect(page.locator('.walk-hud')).toHaveCount(0);
});
