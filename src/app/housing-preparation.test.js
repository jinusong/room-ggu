import test from 'node:test';
import assert from 'node:assert/strict';
import { housingPreparationItems, housingResultFocus } from './housing-preparation.js';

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
