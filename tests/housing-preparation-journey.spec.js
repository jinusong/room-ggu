import { test, expect } from '@playwright/test';

const PROGRESS_KEY = 'room-ggu-housing-preparation-v1';
const FURNITURE_KEY = 'room-ggu-housing-furniture-notes-v1';
const resumeButton = (page) =>
  page.getByRole('button', { name: '내 입주 준비 이어보기', exact: true });

async function result(page, category = 'youth') {
  await page.goto('/?tool=housing');
  await page.locator('[name=referenceDate]').fill('2026-12-05');
  await page
    .getByRole('radio', { name: category === 'student' ? '대학생 계층' : '청년 계층', exact: true })
    .check();
  if (category === 'student') await page.locator('[name=studentStatus]').selectOption('enrolled');
  else await page.locator('[name=birthDate]').fill('2001-08-28');
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.locator('[name=income]').fill('250.4321');
  await page.locator('[name=assets]').fill('1234.5678');
  await page.getByRole('button', { name: '기본 결과 보기', exact: true }).click();
}

test('첫 방문과 빈·무효 저장에는 준비 이어보기를 만들지 않는다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const route of ['/', '/?tool=housing']) {
    await page.goto(route);
    await expect(resumeButton(page)).toHaveCount(0);
  }
  await page.evaluate(
    ({ progress, furniture }) => {
      localStorage.setItem(
        progress,
        JSON.stringify({ version: 1, checked: { notice: false, unknown: true } }),
      );
      localStorage.setItem(
        furniture,
        JSON.stringify({ version: 1, notes: [{ type: 'bed', width: 0, depth: 200 }] }),
      );
    },
    { progress: PROGRESS_KEY, furniture: FURNITURE_KEY },
  );
  for (const route of ['/', '/?tool=housing']) {
    await page.goto(route);
    await expect(resumeButton(page)).toHaveCount(0);
  }
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw Error('blocked');
    };
  });
  await page.reload();
  await expect(resumeButton(page)).toHaveCount(0);
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('학생 준비 기록은 공고 목록과 새 진단에서 열고 답변 복원 없이 각각 지운다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await result(page, 'student');
  const checklist = page.locator('.housing-preparation');
  await checklist.getByRole('checkbox', { name: /모집 대상과 신청 일정 확인/ }).check();
  await checklist.getByRole('checkbox', { name: /재학·입복학 예정 증빙 확인/ }).check();
  const notes = page.locator('.housing-furniture-notes');
  await notes.getByRole('spinbutton', { name: '침대 가로 (cm)' }).fill('100');
  await notes.getByRole('spinbutton', { name: '침대 깊이 (cm)' }).fill('200');
  await notes.getByRole('button', { name: '가구 치수 저장', exact: true }).click();
  await expect(notes.getByRole('status')).toContainText('저장했어요');

  await page.goto('/?view=housing');
  await expect(resumeButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.housing-saved-content')).toBeHidden();
  await resumeButton(page).focus();
  await resumeButton(page).press('Enter');
  await expect(resumeButton(page)).toHaveAttribute('aria-expanded', 'true');
  const saved = page.locator('.housing-saved-preparation');
  await expect(saved.getByText('모집 대상과 신청 일정 확인', { exact: true })).toBeVisible();
  await expect(saved.getByText('재학·입복학 예정 증빙 확인', { exact: true })).toBeVisible();
  await expect(saved.getByText('100 × 200 cm', { exact: true })).toBeVisible();
  await expect(page.locator('.housing-verdict')).toHaveCount(0);

  await page.goto('/?tool=housing');
  await expect(resumeButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  for (const name of ['birthDate', 'married', 'ownsHome'])
    await expect(page.locator(`[name=${name}]`)).toHaveValue('');
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toMatch(/250\.4321|1234\.5678|2001-08-28/);
  await resumeButton(page).focus();
  await resumeButton(page).press('Space');
  await expect(saved.getByText('100 × 200 cm', { exact: true })).toBeVisible();

  await saved.getByRole('button', { name: '체크 기록 지우기', exact: true }).click();
  await expect(resumeButton(page)).toBeFocused();
  await expect(saved.getByText('재학·입복학 예정 증빙 확인', { exact: true })).toHaveCount(0);
  await expect(saved.getByText('100 × 200 cm', { exact: true })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), PROGRESS_KEY)).toBeNull();
  await saved.getByRole('button', { name: '치수 메모 지우기', exact: true }).click();
  await expect(resumeButton(page)).toHaveCount(0);
  await expect(saved.getByRole('status')).toContainText('지웠어요');
  await expect(saved.getByRole('status')).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), FURNITURE_KEY)).toBeNull();
  await page.reload();
  await expect(resumeButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await expect(page.locator('[name=income]')).toHaveValue('');
  await expect(page.locator('[name=assets]')).toHaveValue('');
});

for (const width of [320, 390, 1440])
  test(`결과의 준비 바로가기는 ${width}px에서 키보드로 제목에 초점을 옮기고 화면에 담는다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width === 390 ? 844 : 900 });
    await result(page, width === 320 ? 'student' : 'youth');
    await expect(page.locator('.housing-verdict').getByRole('heading')).toBeFocused();
    const shortcuts = page.getByRole('navigation', { name: '입주 준비 바로가기' });
    await expect(shortcuts.getByRole('button')).toHaveCount(3);
    await expect(shortcuts.getByRole('button').first()).toBeInViewport();
    await shortcuts.getByRole('button').first().focus();
    for (const index of [1, 2]) {
      await page.keyboard.press('Tab');
      await expect(shortcuts.getByRole('button').nth(index)).toBeFocused();
    }
    const verdict = await page.locator('.housing-verdict').textContent();
    for (const [name, section] of [
      ['준비 체크리스트', '.housing-preparation'],
      ['가구 치수 메모', '.housing-furniture-notes'],
      ['입주 준비 메모', '.housing-preparation-memo'],
    ]) {
      const button = shortcuts.getByRole('button', { name, exact: true });
      await button.focus();
      await button.press('Enter');
      const heading = page.locator(section).getByRole('heading');
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      const box = await heading.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
    }
    await expect(page.locator('.housing-verdict')).toHaveText(verdict);
    expect(
      await page
        .locator('.housing-check')
        .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    ).toBe(true);
  });

test('다시 연 공통 체크는 다른 창에서 기록한 항목과 함께 다음 방문에 남는다', async ({ page }) => {
  await page.goto('/?tool=housing');
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, checked: { notice: true } }));
  }, PROGRESS_KEY);
  await page.reload();
  await resumeButton(page).click();
  const panel = page.getByRole('region', { name: '저장한 입주 준비 기록' });
  const documents = panel.getByRole('checkbox', { name: /공고의 제출서류 목록 확인/ });
  await expect(documents).not.toBeChecked();
  const other = await page.context().newPage();
  await other.goto('/?tool=housing');
  await other.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    data.checked['student-jobseeker'] = true;
    localStorage.setItem(key, JSON.stringify(data));
  }, PROGRESS_KEY);
  await documents.check();
  await page.reload();
  await resumeButton(page).click();
  await expect(documents).toBeChecked();
  await expect(panel.getByText('취업준비생 상세 조건과 증빙 확인', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await other.close();
});

test('공통 체크를 저장할 때 쓰기가 거부되면 이전 체크 표시와 기록이 일치한다', async ({ page }) => {
  await page.goto('/?tool=housing');
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, checked: { notice: true } }));
  }, PROGRESS_KEY);
  await page.reload();
  await resumeButton(page).click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('blocked');
    };
  });
  const panel = page.getByRole('region', { name: '저장한 입주 준비 기록' });
  const box = panel.getByRole('checkbox', { name: /공고의 제출서류 목록 확인/ });
  await box.click();
  await expect(panel.getByRole('status')).toContainText('저장하지 못');
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).not.toBeChecked();
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).checked, PROGRESS_KEY),
  ).toEqual({ notice: true });
});

test('결과에서 저장이 다시 허용되면 화면에서 체크한 항목과 다른 창의 기록을 함께 보관한다', async ({
  page,
}) => {
  await result(page, 'student');
  const checklist = page.locator('.housing-preparation');
  const boxes = checklist.getByRole('checkbox');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'room-ggu-housing-preparation-v1') throw Error('blocked');
      return set.call(this, key, value);
    };
    window.allowProgressSave = () => {
      Storage.prototype.setItem = set;
    };
  });
  await boxes.first().check();
  await boxes.nth(1).check();
  await page.evaluate((key) => {
    window.allowProgressSave();
    localStorage.setItem(key, JSON.stringify({ version: 1, checked: { 'youth-status': true } }));
  }, PROGRESS_KEY);
  await boxes.nth(2).check();
  await expect(boxes.first()).toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).checked,
    PROGRESS_KEY,
  );
  expect(stored).toMatchObject({ notice: true, documents: true, 'youth-status': true });
});
