import test from 'node:test';
import assert from 'node:assert/strict';
import {
  housingPreparationItems,
  housingCommonPreparationItems,
  housingSavedPreparationItems,
  housingResultFocus,
} from './housing-preparation.js';

test('대학생의 재학·취업준비생 경로와 청년 준비 항목을 섞지 않는다', () => {
  const enrolled = housingPreparationItems({
    category: 'student',
    studentStatus: 'enrolled',
    children: 'no',
  });
  const jobseeker = housingPreparationItems({
    category: 'student',
    studentStatus: 'jobseeker',
    children: 'no',
  });
  const youth = housingPreparationItems({ category: 'youth', children: 'no' });
  assert(enrolled.some((i) => i.id === 'student-enrolled'));
  assert(!enrolled.some((i) => i.id === 'student-jobseeker' || i.id.startsWith('youth-')));
  assert(jobseeker.some((i) => i.id === 'student-jobseeker'));
  assert(!jobseeker.some((i) => i.id === 'student-enrolled'));
  assert(youth.some((i) => i.id === 'youth-subscription'));
  assert(!youth.some((i) => i.id.startsWith('student-')));
});

test('미입력과 자녀·자동차 해당 여부에 맞춰 확인 항목을 남긴다', () => {
  const empty = housingPreparationItems();
  assert(empty.some((i) => i.id === 'category'));
  assert(empty.some((i) => i.id === 'children'));
  assert(!empty.some((i) => i.id === 'car'));
  const answers = { category: 'youth', car: 'yes', children: 'no' };
  const items = housingPreparationItems(answers);
  assert(items.some((i) => i.id === 'car'));
  assert(!items.some((i) => i.id === 'children'));
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  assert.deepEqual(answers, { category: 'youth', car: 'yes', children: 'no' });
});

test('미충족을 미확인보다 먼저 안내하고 원래 판정은 수정하지 않는다', () => {
  const result = {
    status: 'fail',
    checks: [
      { label: '혼인 여부', status: 'review' },
      { label: '월평균 소득', status: 'fail' },
      { label: '총자산', status: 'met' },
      { label: '자동차', status: 'fail' },
    ],
  };
  const original = structuredClone(result);
  assert.deepEqual(
    housingResultFocus(result).checks.map((c) => c.label),
    ['월평균 소득', '자동차', '혼인 여부'],
  );
  assert.deepEqual(result, original);
  const met = housingResultFocus({ status: 'met', checks: [{ status: 'met' }] });
  assert.deepEqual(met.checks, []);
  assert.match(met.detail, /신청할 공고에서 따로/);
});

test('다시 보기는 모든 유형에서 실제 체크한 원본 항목만 모으며 자격을 추정하지 않는다', () => {
  const paths = [
    {},
    { category: 'student', studentStatus: 'enrolled' },
    { category: 'student', studentStatus: 'jobseeker' },
    { category: 'student' },
    { category: 'youth' },
  ];
  const originals = new Map(
    paths
      .flatMap((answers) => housingPreparationItems({ ...answers, children: 'yes', car: 'yes' }))
      .map((item) => [item.id, item]),
  );
  assert.equal(originals.size, 14);
  const checked = Object.fromEntries([...originals.keys()].map((id) => [id, true]));
  const before = structuredClone(checked);
  const saved = housingSavedPreparationItems(checked);
  assert.equal(saved.length, originals.size);
  assert.equal(new Set(saved.map((item) => item.id)).size, saved.length);
  for (const item of saved) assert.deepEqual(item, originals.get(item.id));
  assert.deepEqual(checked, before);
  assert.deepEqual(
    housingSavedPreparationItems({ 'student-jobseeker': true, 'youth-status': true }).map(
      (item) => item.id,
    ),
    ['student-jobseeker', 'youth-status'],
  );
});

test('다시 보기에서 미체크·알 수 없는 ID·진단 답변과 비정상 체크는 표시하지 않는다', () => {
  for (const checked of [undefined, null, {}, { notice: false }, { notice: 'true' }, { notice: 1 }])
    assert.deepEqual(housingSavedPreparationItems(checked), []);
  assert.deepEqual(
    housingSavedPreparationItems({
      notice: true,
      income: '250',
      birthDate: '2001-08-28',
      fake: true,
    }).map((item) => item.id),
    ['notice'],
  );
});

test('다시 보기에서 편집하는 공통 항목은 실제 공통·입주 준비 원본 다섯 개뿐이다', () => {
  const common = housingCommonPreparationItems();
  assert.deepEqual(
    common.map((item) => item.id),
    ['notice', 'documents', 'scope', 'furniture', 'drawing'],
  );
  for (const answers of [
    {},
    { category: 'student', studentStatus: 'enrolled', car: 'yes', children: 'yes' },
    { category: 'student', studentStatus: 'jobseeker', children: 'no' },
    { category: 'youth', children: 'no' },
  ]) {
    const items = housingPreparationItems(answers);
    for (const item of common)
      assert.deepEqual(
        item,
        items.find((candidate) => candidate.id === item.id),
      );
  }
  common.pop();
  assert.equal(housingCommonPreparationItems().length, 5);
});
