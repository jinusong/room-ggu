import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveHousingFeatures } from './housing-features.js';
import {
  HOUSING_PROGRESS_KEY,
  readProgress,
  writeProgress,
  updateProgress,
  clearProgress,
} from './housing-progress.js';
import {
  HOUSING_FURNITURE_KEY,
  furnitureMeasure,
  readFurnitureNotes,
  writeFurnitureNotes,
  cleanFurnitureNotes,
} from './housing-furniture-notes.js';
import { preparationMemo } from './housing-preparation-memo.js';

function memory() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
}

test('네 기능은 모든 켜기·끄기 조합에서 서로의 설정을 바꾸지 않는다', () => {
  const pairs = [
    ['preparationChecklist', 'VITE_HOUSING_CHECKLIST'],
    ['checklistPersistence', 'VITE_HOUSING_CHECKLIST_PERSISTENCE'],
    ['preparationMemo', 'VITE_HOUSING_PREPARATION_MEMO'],
    ['furnitureBridge', 'VITE_HOUSING_FURNITURE_BRIDGE'],
  ];
  for (let bits = 0; bits < 16; bits++) {
    const env = Object.fromEntries(pairs.map(([, key], i) => [key, String(!!(bits & (1 << i)))]));
    const flags = resolveHousingFeatures(env);
    pairs.forEach(([key], i) => assert.equal(flags[key], !!(bits & (1 << i))));
  }
});

test('체크 기록에는 허용한 체크 여부만 보관하고 손상·차단된 저장소를 견딘다', () => {
  const storage = memory();
  assert.equal(
    writeProgress(
      { notice: true, scope: false, income: '250.4321', birthDate: '2001-08-28', children: 'yes' },
      () => storage,
    ),
    true,
  );
  assert.deepEqual(JSON.parse(storage.getItem(HOUSING_PROGRESS_KEY)), {
    version: 1,
    checked: { notice: true },
  });
  assert.deepEqual(
    readProgress(() => storage),
    { checked: { notice: true }, saved: true },
  );
  assert.equal(
    clearProgress(() => storage),
    true,
  );
  assert.deepEqual(readProgress(() => storage).checked, {});
  storage.setItem(HOUSING_PROGRESS_KEY, '{broken');
  assert.deepEqual(
    readProgress(() => storage),
    { checked: {}, saved: false },
  );
  const denied = () => {
    throw Error('blocked');
  };
  assert.equal(writeProgress({ notice: true }, denied), false);
  assert.equal(readProgress(denied).saved, false);
  assert.equal(clearProgress(denied), false);
});

test('한 항목을 바꿀 때 다른 창의 체크를 보존하고 쓰기 차단 중에는 화면의 체크를 이어 쓴다', () => {
  const storage = memory();
  const access = () => storage;
  writeProgress({ 'student-jobseeker': true }, access);
  assert.deepEqual(updateProgress({ notice: true }, { drawing: true }, access), {
    saved: true,
    checked: { 'student-jobseeker': true, notice: true },
  });
  storage.setItem = () => {
    throw Error('blocked');
  };
  const first = updateProgress({ scope: true }, readProgress(access).checked, access);
  const next = updateProgress({ scope: true, documents: true }, first.checked, access);
  assert.equal(next.saved, false);
  assert.equal(next.checked.scope, true);
  assert.equal(next.checked.documents, true);
  assert.deepEqual(readProgress(access).checked, { 'student-jobseeker': true, notice: true });
});

test('가구 치수는 정해진 두 종류의 실제 수치만 저장하며 배치 좌표·진단값을 버린다', () => {
  const storage = memory();
  const notes = [
    { type: 'bed', width: 100, depth: 200, income: 123, x: 4 },
    { type: 'desk', width: 120.5, depth: 60 },
    { type: 'script', width: 10, depth: 10 },
  ];
  assert.equal(
    writeFurnitureNotes(notes, () => storage),
    true,
  );
  assert.deepEqual(readFurnitureNotes(() => storage).notes, [
    { type: 'bed', width: 100, depth: 200 },
    { type: 'desk', width: 120.5, depth: 60 },
  ]);
  assert(!storage.getItem(HOUSING_FURNITURE_KEY).includes('income'));
  for (const value of ['', undefined, -1, 0, 1500.1, Infinity, 'NaN', '1e2', '100.12'])
    assert.equal(furnitureMeasure(value), null);
  assert.equal(furnitureMeasure('1'), 1);
  assert.equal(furnitureMeasure('1500'), 1500);
  assert.deepEqual(cleanFurnitureNotes([{ type: 'bed', width: 100 }]), []);
  storage.setItem(HOUSING_FURNITURE_KEY, 'null');
  assert.deepEqual(readFurnitureNotes(() => storage).notes, []);
  assert.equal(
    writeFurnitureNotes(notes, () => {
      throw Error('denied');
    }),
    false,
  );
});

test('내려받는 메모는 금액·생년월일·상세 답변을 빼고 HTML을 안전하게 표시한다', () => {
  const html = preparationMemo({
    date: '2026-12-05',
    result: {
      status: 'review',
      birthDate: '2001-08-28',
      checks: [{ label: '월평균 소득', status: 'review', detail: '250.4321만원 1234.5678만원' }],
    },
    items: [
      { id: 'notice', title: '<img src=x onerror=alert(1)>', detail: '<script>alert(1)</script>' },
    ],
    checked: { notice: true },
    furniture: [{ type: 'bed', width: 100, depth: 200 }],
  });
  assert(!html.includes('2001-08-28'));
  assert(!html.includes('250.4321'));
  assert(!html.includes('1234.5678'));
  assert(!html.includes('<script>'));
  assert(!html.includes('<img'));
  assert(html.includes('&lt;script&gt;'));
  assert(html.includes('100 cm'));
  assert(html.includes('☑'));
  const isolated = preparationMemo({ result: { checks: [] } });
  assert(!isolated.includes('<h2>준비 체크리스트</h2>'));
  assert(!isolated.includes('<h2>가져갈 가구 치수</h2>'));
});
