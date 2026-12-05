import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ageOnNotice,
  ageOnDate,
  parseHousingMoney,
  emptyHousingAnswers,
  evaluateHousing,
  housingSession,
  setHousingSession,
  resetHousingSession,
} from './housing.js';

const youth = (patch = {}) => ({
  ...emptyHousingAnswers(),
  category: 'youth',
  birthDate: '2001-08-28',
  married: 'no',
  ownsHome: 'no',
  residence: '수원시',
  activity: 'none',
  targetDistrict: '강남구',
  householdSize: '1',
  scopeConfirmed: 'yes',
  income: '250',
  assets: '3000',
  car: 'no',
  subscription: 'yes',
  children: 'no',
  ...patch,
});
test('공고일 기준 생일과 잘못된 날짜를 구분한다', () => {
  assert.equal(ageOnNotice('2007-08-28'), 19);
  assert.equal(ageOnNotice('2007-08-29'), 18);
  assert.equal(ageOnNotice('1986-08-29'), 39);
  assert.equal(ageOnNotice('1986-08-28'), 40);
  for (const value of ['', '2001-02-29', '2027-01-01', 'garbage'])
    assert.equal(ageOnNotice(value), null);
});
test('미입력은 0원·3순위·충족으로 바꾸지 않는다', () => {
  const r = evaluateHousing(emptyHousingAnswers());
  assert.equal(r.status, 'review');
  assert.equal(r.general.rank, null);
  assert.equal(r.priority.rank, null);
  assert.equal(evaluateHousing(youth({ income: '' })).status, 'review');
  assert.equal(evaluateHousing(youth({ income: '-1' })).status, 'review');
  assert.equal(evaluateHousing(youth({ income: '0' })).status, 'met');
});
test('일반공급은 최상위 지역을 적용하되 미확인 지역이 있으면 낮은 순위를 확정하지 않는다', () => {
  assert.equal(evaluateHousing(youth()).general.rank, 2);
  assert.equal(evaluateHousing(youth({ activity: '서울특별시' })).general.rank, 1);
  assert.equal(evaluateHousing(youth({ residence: 'other' })).general.rank, 3);
  assert.equal(evaluateHousing(youth({ activity: '' })).general.rank, null);
  assert.equal(
    evaluateHousing(youth({ category: 'student', studentStatus: '' })).general.rank,
    null,
  );
  assert.equal(evaluateHousing(youth({ residence: '서울특별시', activity: '' })).general.rank, 1);
});
test('일반공급 1순위와 우선공급 1·2순위는 독립이다', () => {
  let r = evaluateHousing(youth({ residence: '서울특별시', residenceDistrict: '마포구' }));
  assert.equal(r.general.rank, 1);
  assert.equal(r.priority.rank, 2);
  r = evaluateHousing(youth({ residence: '서울특별시', residenceDistrict: '강남구' }));
  assert.equal(r.priority.rank, 1);
  assert.equal(evaluateHousing(youth()).priority.outside, true);
});
test('대학생 우선공급은 캠퍼스, 취업준비생은 거주지로 비교한다', () => {
  const a = youth({
    category: 'student',
    studentStatus: 'enrolled',
    residence: '서울특별시',
    residenceDistrict: '강남구',
    activity: '서울특별시',
    activityDistrict: '마포구',
  });
  assert.equal(evaluateHousing(a).priority.rank, 2);
  assert.equal(evaluateHousing({ ...a, studentStatus: 'jobseeker' }).priority.rank, 1);
});
test('정확한 소득·자산 한도와 평가 범위 확인을 적용한다', () => {
  assert.equal(evaluateHousing(youth({ income: '457.6036', assets: '25100' })).status, 'met');
  assert.equal(evaluateHousing(youth({ income: '457.6037' })).status, 'fail');
  assert.equal(evaluateHousing(youth({ assets: '25100.0001' })).status, 'fail');
  assert.equal(evaluateHousing(youth({ scopeConfirmed: 'no' })).status, 'review');
  assert.equal(evaluateHousing(youth({ children: 'yes', income: '9999' })).status, 'review');
  assert.equal(evaluateHousing(youth({ householdSize: 'other' })).status, 'review');
});
test('자동차와 자격 미충족은 지역 1순위여도 유지된다', () => {
  const a = youth({ car: 'yes', carValue: '4542', residence: '서울특별시' });
  assert.equal(evaluateHousing(a).status, 'met');
  assert.equal(evaluateHousing({ ...a, carValue: '4542.0001' }).status, 'fail');
  const r = evaluateHousing({ ...a, married: 'yes' });
  assert.equal(r.general.rank, 1);
  assert.equal(r.status, 'fail');
  assert.equal(
    evaluateHousing({ ...a, category: 'student', studentStatus: 'enrolled' }).status,
    'fail',
  );
});
test('사회초년생·취업준비생 예외는 탈락으로 단정하지 않는다', () => {
  assert.equal(evaluateHousing(youth({ birthDate: '1980-01-01' })).status, 'review');
  assert.equal(
    evaluateHousing(youth({ category: 'student', studentStatus: 'jobseeker' })).status,
    'review',
  );
});
test('메모리 답변 초기화가 개인정보를 남기지 않는다', () => {
  setHousingSession(youth(), 3);
  assert.equal(housingSession().step, 3);
  resetHousingSession();
  assert.equal(housingSession().answers.income, '');
  assert.equal(housingSession().step, 0);
});

test('간편 진단은 선택한 기준일로 나이를 계산하고 지역은 기본적으로 계산하지 않는다', () => {
  const a = youth({ birthDate: '2007-10-01' });
  const before = evaluateHousing(a, { mode: 'basic', referenceDate: '2026-09-30' });
  const after = evaluateHousing(a, { mode: 'basic', referenceDate: '2026-10-01' });
  assert.equal(before.status, 'review');
  assert.equal(after.status, 'met');
  assert.equal(after.general.skipped, true);
  assert.equal(after.priority.skipped, true);
  assert.equal(
    evaluateHousing(a, { mode: 'basic', referenceDate: '2026-10-01', includeRegion: true }).general
      .rank,
    2,
  );
});

test('잘못된 기준일과 준비하지 않은 연도에 오래된 금액 기준을 확정 적용하지 않는다', () => {
  for (const referenceDate of ['', '2026-02-30', '2025-12-31', '2027-01-01']) {
    const r = evaluateHousing(youth({ income: '99999', assets: '999999' }), {
      mode: 'basic',
      referenceDate,
    });
    assert.equal(r.status, 'review');
    assert.equal(r.checks.find((c) => c.label === '월평균 소득').status, 'review');
    assert.equal(r.checks.find((c) => c.label === '총자산').status, 'review');
  }
  assert.equal(ageOnDate('2001-02-29', '2026-12-05'), null);
  assert.equal(ageOnDate('2001-01-01', '2026-02-30'), null);
});

test('화면 환산과 판정이 같은 금액 검증을 사용하며 공백과 음수를 0으로 바꾸지 않는다', () => {
  assert.equal(parseHousingMoney('250'), 2500000);
  assert.equal(parseHousingMoney('0'), 0);
  assert.equal(parseHousingMoney('457.6036'), 4576036);
  for (const value of ['', ' ', '-5', '1e6', '1.12345', 'NaN', 'Infinity'])
    assert.equal(parseHousingMoney(value), null);
});
