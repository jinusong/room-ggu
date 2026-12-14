import { test, expect } from '@playwright/test';
import { freshState, makeItem } from '../src/data.js';
import { createShareURL } from '../src/app/share.js';

async function boot(page, { denyClipboard = false } = {}) {
  await page.addInitScript(
    ({ denyClipboard }) => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return String(type).includes('webgl') ? null : original.call(this, type, ...args);
      };
      window.__shareCopies = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (value) => {
            if (denyClipboard) throw Error('denied');
            window.__shareCopies.push(value);
          },
        },
      });
    },
    { denyClipboard },
  );
  await page.goto('/?model=off');
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.evaluate(() => window.__roomggu.store.dismissToast());
}
async function outgoing(page) {
  await page.getByRole('button', { name: '파일과 설정', exact: true }).click();
  await page.getByRole('menuitem', { name: '배치 링크 공유', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '배치 링크 공유', exact: true });
  await expect(dialog.getByRole('textbox', { name: '공유 링크', exact: true })).toHaveValue(
    /^https:\/\/jinusong\.github\.io\/room-ggu\/#layout=v1\./,
  );
  return dialog;
}
const currentName = (page) => page.evaluate(() => window.__roomggu.app.state.name);

test('공유 메뉴는 명시적인 복사만 허용하고 읽기 전용 링크와 이름 경고를 보여 준다', async ({
  page,
}) => {
  await boot(page);
  const before = await currentName(page);
  const dialog = await outgoing(page);
  await expect(dialog).toContainText('이름에 개인정보가 없는지 확인하세요');
  await expect(dialog).toContainText('대화·사진·체형 설정은 빠져요');
  expect(await page.evaluate(() => window.__shareCopies.length)).toBe(0);
  await expect(dialog.getByRole('textbox', { name: '공유 링크', exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  await dialog.getByRole('button', { name: '링크 복사', exact: true }).click();
  await expect(dialog).toContainText('링크를 복사했어요.');
  expect(await page.evaluate(() => window.__shareCopies.length)).toBe(1);
  expect(await currentName(page)).toBe(before);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button', { name: '파일과 설정', exact: true })).toBeFocused();
});

test('클립보드 거부 시 링크를 보존하고 직접 복사할 수 있게 선택한다', async ({ page }) => {
  await boot(page, { denyClipboard: true });
  const dialog = await outgoing(page);
  await dialog.getByRole('button', { name: '링크 복사', exact: true }).click();
  await expect(dialog).toContainText('링크를 선택해 직접 복사해 주세요.');
  const field = dialog.getByRole('textbox', { name: '공유 링크', exact: true });
  await expect(field).toBeFocused();
  expect(await field.evaluate((el) => el.selectionEnd - el.selectionStart)).toBe(
    (await field.inputValue()).length,
  );
});

test('받은 링크는 확인 전에 기존 배치를 유지하고 취소·적용·실행 취소를 지원한다', async ({
  page,
}) => {
  await boot(page);
  const before = await page.evaluate(() => structuredClone(window.__roomggu.app.state));
  const incoming = freshState();
  incoming.name = '공유받은 190cm 책상 방';
  incoming.items = [{ ...makeItem('desk'), dims: [190, 74, 90], x: 0.5, angle: 17.35 }];
  const hash = new URL(await createShareURL(incoming)).hash;
  await page.evaluate((hash) => {
    location.hash = hash;
  }, hash);
  const dialog = page.getByRole('dialog', { name: '링크로 받은 배치', exact: true });
  await expect(dialog.getByRole('button', { name: '이 배치 열기', exact: true })).toBeEnabled();
  expect(await currentName(page)).toBe(before.name);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Delete');
  expect(await currentName(page)).toBe(before.name);
  await dialog.getByRole('button', { name: '지금 배치 유지', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  expect(await currentName(page)).toBe(before.name);
  await page.evaluate((hash) => {
    location.hash = hash;
  }, hash);
  await expect(dialog.getByRole('button', { name: '이 배치 열기', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '이 배치 열기', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(await currentName(page)).toBe(incoming.name);
  expect(await page.evaluate(() => window.__roomggu.app.state.items[0].dims)).toEqual([
    190, 74, 90,
  ]);
  expect(new URL(page.url()).hash).toBe('');
  await page.getByRole('button', { name: '실행 취소', exact: true }).click();
  expect(await currentName(page)).toBe(before.name);
  expect(await page.evaluate(() => window.__roomggu.app.state.items)).toEqual(before.items);
});

test('손상된 링크의 오류는 기존 배치를 보존하고 적용을 막는다', async ({ page }) => {
  await boot(page);
  const before = await currentName(page);
  await page.evaluate(() => {
    location.hash = '#layout=v1.YWJj';
  });
  const dialog = page.getByRole('dialog', { name: '링크로 받은 배치', exact: true });
  await expect(dialog.getByRole('alert')).toContainText('배치 링크가 올바르지 않아요.');
  await expect(dialog.getByRole('button', { name: '이 배치 열기', exact: true })).toBeDisabled();
  expect(await currentName(page)).toBe(before);
  await dialog.getByRole('button', { name: '지금 배치 유지', exact: true }).click();
  expect(new URL(page.url()).hash).toBe('');
});

test('첫 방문에서도 링크 미리보기를 먼저 열고 이름의 HTML을 실행하지 않는다', async ({ page }) => {
  const incoming = freshState();
  incoming.name = '<img src=x onerror=alert(1)>';
  const hash = new URL(await createShareURL(incoming)).hash;
  await page.addInitScript(() => localStorage.setItem('room-ggu-model', 'off'));
  await page.goto('/' + hash);
  const dialog = page.getByRole('dialog', { name: '링크로 받은 배치', exact: true });
  await expect(dialog.getByRole('button', { name: '이 배치 열기', exact: true })).toBeEnabled();
  await expect(dialog.locator('img')).toHaveCount(0);
  await dialog.getByRole('button', { name: '이 배치 열기', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(await currentName(page)).toBe(incoming.name);
  expect(new URL(page.url()).hash).toBe('');
});

test('긴 이름·900px 화면에서도 도면과 핵심 동작을 가리지 않고 키보드를 창 안에 둔다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await boot(page);
  const incoming = freshState();
  incoming.name = '긴 방 이름 '.repeat(12);
  const hash = new URL(await createShareURL(incoming)).hash;
  await page.evaluate((hash) => {
    location.hash = hash;
  }, hash);
  const dialog = page.getByRole('dialog', { name: '링크로 받은 배치', exact: true });
  await expect(dialog.getByRole('button', { name: '이 배치 열기', exact: true })).toBeEnabled();
  await expect(dialog.getByRole('img', { name: '공유할 배치 평면도', exact: true })).toBeVisible();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  const box = await dialog.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(720);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
