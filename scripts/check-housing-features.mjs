// 실제 배포 빌드에서 기능을 각각 꺼도 진단·배치가 유지되는지 검사한다.
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
const root = fileURLToPath(new URL('..', import.meta.url));
const vite = join(root, 'node_modules/vite/bin/vite.js');
const out = await mkdtemp(join(tmpdir(), 'room-ggu-housing-features-'));
const envKeys = [
  'VITE_HOUSING_CHECKLIST',
  'VITE_HOUSING_CHECKLIST_PERSISTENCE',
  'VITE_HOUSING_PREPARATION_MEMO',
  'VITE_HOUSING_FURNITURE_BRIDGE',
];
const cases = [
  ['all-on', [true, true, true, true]],
  ['all-off', [false, false, false, false]],
  ...envKeys.map((key, i) => [key + '-off', envKeys.map((_, j) => i !== j)]),
];
function build(flags) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [vite, 'build', '--outDir', out, '--emptyOutDir'], {
      cwd: root,
      env: {
        ...process.env,
        ...Object.fromEntries(envKeys.map((key, i) => [key, String(flags[i])])),
      },
    });
    let log = '';
    child.stdout.on('data', (data) => {
      log += data;
    });
    child.stderr.on('data', (data) => {
      log += data;
    });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(Error(log))));
  });
}
const port = await new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const port = probe.address().port;
    probe.close(() => resolve(port));
  });
});
let server, browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(!process.env.CI ? { channel: 'chrome' } : {}),
  });
  for (const [name, flags] of cases) {
    await build(flags);
    if (!server) {
      server = spawn(
        process.execPath,
        [
          vite,
          'preview',
          '--outDir',
          out,
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--strictPort',
        ],
        { cwd: root, stdio: 'ignore' },
      );
      let ready = false;
      for (let i = 0; i < 80; i++) {
        try {
          if ((await fetch(`http://127.0.0.1:${port}`)).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      if (!ready) throw Error('Feature test preview did not start');
    }
    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem(
        'room-ggu-housing-preparation-v1',
        JSON.stringify({ version: 1, checked: { notice: true } }),
      );
      localStorage.setItem(
        'room-ggu-housing-furniture-notes-v1',
        JSON.stringify({ version: 1, notes: [{ type: 'bed', width: 100, depth: 200 }] }),
      );
      window.__housingStorageWrites = [];
      window.__housingStorageReads = [];
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        window.__housingStorageReads.push(key);
        return get.call(this, key);
      };
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        window.__housingStorageWrites.push(key);
        return set.call(this, key, value);
      };
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/?tool=housing`);
    await expect(page.locator('[name=referenceDate]')).toBeVisible();
    const savedChecks = flags[0] && flags[1];
    const resume = page.getByRole('button', { name: '내 입주 준비 이어보기' });
    await expect(resume).toHaveCount(savedChecks || flags[3] ? 1 : 0);
    if (savedChecks || flags[3]) {
      await resume.click();
      const panel = page.getByRole('region', { name: '저장한 입주 준비 기록' });
      await expect(panel.getByText('모집 대상과 신청 일정 확인')).toHaveCount(savedChecks ? 1 : 0);
      await expect(panel.getByText('100 × 200 cm')).toHaveCount(flags[3] ? 1 : 0);
    }
    const reads = await page.evaluate(() => window.__housingStorageReads);
    expect(reads.includes('room-ggu-housing-preparation-v1')).toBe(savedChecks);
    expect(reads.includes('room-ggu-housing-furniture-notes-v1')).toBe(flags[3]);
    await page.getByRole('button', { name: '다음', exact: true }).click();
    await page.getByRole('button', { name: '기본 결과 보기', exact: true }).click();
    await expect(page.locator('.housing-verdict')).toContainText('추가 확인 필요');
    await expect(page.locator('.housing-preparation')).toHaveCount(flags[0] ? 1 : 0);
    await expect(page.locator('.housing-preparation-memo')).toHaveCount(flags[2] ? 1 : 0);
    await expect(page.locator('.housing-furniture-notes')).toHaveCount(flags[3] ? 1 : 0);
    const jumps = page.getByRole('navigation', { name: '입주 준비 바로가기' });
    await expect(jumps.getByRole('button', { name: '준비 체크리스트' })).toHaveCount(
      flags[0] ? 1 : 0,
    );
    await expect(jumps.getByRole('button', { name: '입주 준비 메모' })).toHaveCount(
      flags[2] ? 1 : 0,
    );
    await expect(jumps.getByRole('button', { name: '가구 치수 메모' })).toHaveCount(
      flags[3] ? 1 : 0,
    );
    if (flags[0]) {
      const box = page.locator('.housing-preparation').getByRole('checkbox').first();
      if (flags[1]) await expect(box).toBeChecked();
      else await expect(box).not.toBeChecked();
      await box.click();
      expect(
        (await page.evaluate(() => window.__housingStorageWrites)).includes(
          'room-ggu-housing-preparation-v1',
        ),
      ).toBe(flags[1]);
    }
    if (flags[2]) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: '준비 메모 내려받기', exact: true }).click(),
      ]);
      const html = await readFile(await download.path(), 'utf8');
      expect(html.includes('<h2>준비 체크리스트</h2>')).toBe(flags[0]);
      expect(html.includes('<h2>가져갈 가구 치수</h2>')).toBe(flags[3]);
    }
    await page.getByText('지원 도면에서 가구 배치 체험하기', { exact: true }).click();
    await expect(page.getByRole('link', { name: '내 가구로 두 주택형 비교' })).toHaveCount(
      flags[3] ? 1 : 0,
    );
    await page.getByRole('link', { name: '16A · 16.98㎡ 가구 놓기' }).click();
    await expect(page.locator('.hp-board')).toBeVisible();
    await expect(page.locator('.housing-furniture-import')).toHaveCount(flags[3] ? 1 : 0);
    await page.goto(`http://127.0.0.1:${port}/?tool=furniture-fit`);
    if (flags[3]) {
      await expect(page.locator('[name=bed-width]')).toHaveValue('100');
      await page.getByRole('button', { name: '두 주택형에 놓아 보기' }).click();
      await expect(page.locator('[data-trial-item="bed"]')).toHaveCount(2);
    } else {
      await expect(page.getByRole('button', { name: '도면 있는 공고' })).toBeVisible();
      await page.getByRole('button', { name: '다른 도구' }).click();
      await expect(page.locator('a[href="?tool=furniture-fit"]')).toHaveCount(0);
      expect(await page.evaluate(() => window.__housingStorageReads)).not.toContain(
        'room-ggu-housing-furniture-notes-v1',
      );
    }
    expect(errors).toEqual([]);
    await context.close();
    console.log(`PASS ${name}`);
  }
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    await new Promise((resolve) => {
      server.once('exit', resolve);
      server.kill();
    });
  }
  await rm(out, { recursive: true, force: true });
}
