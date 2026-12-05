import criteria from './housing-criteria.json' with { type: 'json' };

export const HOUSING_NOTICE = criteria;
export const HOUSING_BASE_YEAR = criteria.baseYear;
export function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export const SEOUL_DISTRICTS =
  '강남구 강동구 강북구 강서구 관악구 광진구 구로구 금천구 노원구 도봉구 동대문구 동작구 마포구 서대문구 서초구 성동구 성북구 송파구 양천구 영등포구 용산구 은평구 종로구 중구 중랑구'.split(
    ' ',
  );
export const HOUSING_REGIONS = [
  ...criteria.generalSupplyRegionRules.rank1Regions,
  ...criteria.generalSupplyRegionRules.rank2Regions,
];
export const emptyHousingAnswers = () => ({
  notice: 'sh-2026-2',
  referenceDate: localToday(),
  compareRegion: false,
  category: '',
  birthDate: '',
  married: '',
  ownsHome: '',
  studentStatus: '',
  residence: '',
  residenceDistrict: '',
  activity: '',
  activityDistrict: '',
  targetDistrict: '',
  householdSize: '',
  scopeConfirmed: '',
  income: '',
  assets: '',
  car: '',
  carValue: '',
  subscription: '',
  children: '',
});

// 사용자 답변을 대화·배치 저장소와 분리한다. 새로고침하면 사라진다.
let session = { answers: emptyHousingAnswers(), step: 0 };
export const housingSession = () => session;
export function setHousingSession(answers, step) {
  session = { answers: { ...answers }, step };
}
export function resetHousingSession() {
  session = { answers: emptyHousingAnswers(), step: 0 };
  return session;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
export function ageOnDate(value, referenceDate) {
  if (!validDate(value) || !validDate(referenceDate) || value > referenceDate) return null;
  const [y, m, d] = value.split('-').map(Number);
  const [ny, nm, nd] = referenceDate.split('-').map(Number);
  return ny - y - (nm < m || (nm === m && nd < d) ? 1 : 0);
}
export const ageOnNotice = (value) => ageOnDate(value, criteria.noticeDate);

// 금액 필드는 만원 단위. 빈칸·음수·비정상 숫자를 0으로 해석하지 않는다.
export function parseHousingMoney(value) {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,4})?$/.test(value.trim())) return null;
  const n = Math.round(Number(value) * 10000);
  return Number.isSafeInteger(n) ? n : null;
}
const money = parseHousingMoney;
const unknown = (label, detail) => ({ label, status: 'review', detail });
const yesNo = (value, pass, label, ok, bad) =>
  !['yes', 'no'].includes(value)
    ? unknown(label, '아직 답하지 않았어요.')
    : { label, status: value === pass ? 'met' : 'fail', detail: value === pass ? ok : bad };

function generalRank(a) {
  if (!['student', 'youth'].includes(a.category))
    return { rank: null, detail: '신청 계층을 선택해 주세요.' };
  if (
    a.category === 'student' &&
    !['enrolled', 'jobseeker'].includes(a.studentStatus) &&
    !criteria.generalSupplyRegionRules.rank1Regions.includes(a.residence)
  )
    return { rank: null, detail: '대학생·취업준비생 구분과 대학 소재지 확인이 필요해요.' };
  const applicableActivity = a.category !== 'student' || a.studentStatus === 'enrolled';
  const regions = applicableActivity ? [a.residence, a.activity] : [a.residence];
  // 미확인 지역에 1순위 근거가 있을 수 있으므로 2·3순위를 확정하지 않는다.
  if (regions.some((r) => criteria.generalSupplyRegionRules.rank1Regions.includes(r)))
    return {
      rank: 1,
      detail: '입력한 거주지 또는 해당 계층의 활동 지역이 서울·공고상 연접지역에 있어요.',
    };
  if (regions.some((r) => !HOUSING_REGIONS.includes(r) && !['other', 'none'].includes(r)))
    return { rank: null, detail: '거주지와 학교·소득근거지 정보를 확인해 주세요.' };
  if (regions.some((r) => criteria.generalSupplyRegionRules.rank2Regions.includes(r)))
    return { rank: 2, detail: '입력한 지역이 공고의 2순위 지역에 해당해요.' };
  return { rank: 3, detail: '입력한 지역은 공고의 1·2순위 지역에 해당하지 않아요.' };
}

function priorityRank(a) {
  if (!SEOUL_DISTRICTS.includes(a.targetDistrict))
    return { rank: null, detail: '관심 단지가 위치한 서울 자치구를 선택해 주세요.' };
  let fields;
  if (a.category === 'student') {
    if (!['enrolled', 'jobseeker'].includes(a.studentStatus))
      return { rank: null, detail: '대학생·취업준비생 구분을 확인해 주세요.' };
    fields =
      a.studentStatus === 'enrolled'
        ? [['activity', 'activityDistrict']]
        : [['residence', 'residenceDistrict']];
  } else if (a.category === 'youth')
    fields = [
      ['residence', 'residenceDistrict'],
      ['activity', 'activityDistrict'],
    ];
  else return { rank: null, detail: '신청 계층을 선택해 주세요.' };
  if (fields.some(([r, d]) => a[r] === '서울특별시' && a[d] === a.targetDistrict))
    return { rank: 1, detail: '해당 계층의 지역이 관심 단지의 자치구와 같아요.' };
  if (fields.some(([r, d]) => !a[r] || (a[r] === '서울특별시' && !SEOUL_DISTRICTS.includes(a[d]))))
    return { rank: null, detail: '해당 계층의 지역·서울 자치구 정보가 더 필요해요.' };
  if (fields.some(([r]) => a[r] === '서울특별시'))
    return { rank: 2, detail: '해당 계층의 지역이 관심 단지와 다른 서울 자치구에 있어요.' };
  return {
    rank: null,
    outside: true,
    detail: '입력한 정보로는 우선공급 지역 요건에 해당하지 않아요.',
  };
}

export function evaluateHousing(
  a,
  { mode = 'notice', referenceDate = criteria.noticeDate, includeRegion = mode !== 'basic' } = {},
) {
  const checks = [];
  const basisSupported =
    validDate(referenceDate) &&
    (mode !== 'basic' || Number(referenceDate.slice(0, 4)) === HOUSING_BASE_YEAR);
  const age = basisSupported ? ageOnDate(a.birthDate, referenceDate) : null;
  const dateLabel = mode === 'basic' ? '선택한 기준일' : '공고일';
  if (!basisSupported)
    checks.push(
      unknown(
        '기준일',
        `${HOUSING_BASE_YEAR}년 기본 기준만 준비되어 있어요. 유효한 해당 연도 날짜를 선택하거나 최신 기준을 확인해 주세요.`,
      ),
    );
  checks.push(
    yesNo(
      a.married,
      'no',
      '혼인 여부',
      '혼인 중이 아니라고 입력했어요.',
      '기본 기준의 대학생·청년 계층은 혼인 중이 아니어야 해요.',
    ),
  );
  checks.push(
    yesNo(
      a.ownsHome,
      'no',
      '본인 주택 소유',
      '본인 명의 주택이 없다고 입력했어요.',
      '주택 소유로 입력했어요. 소유 판정 예외는 공고를 확인해 주세요.',
    ),
  );
  if (a.category === 'youth') {
    checks.push(
      age === null
        ? unknown('청년 연령', '유효한 생년월일을 입력해 주세요.')
        : age >= 19 && age <= 39
          ? { label: '청년 연령', status: 'met', detail: `${dateLabel} 기준 만 ${age}세예요.` }
          : unknown(
              '청년 연령',
              `만 ${age}세로 일반 청년 연령 밖이에요. 사회초년생 별도 경로는 공고 확인이 필요해요.`,
            ),
    );
    checks.push(
      yesNo(
        a.subscription,
        'yes',
        '청약저축',
        '입주 전 가입사실을 증명할 수 있다고 입력했어요.',
        '입주 전 가입사실 증명이 필요해요. 지금 미가입이어도 가입 예정이면 답변을 수정해 주세요.',
      ),
    );
  } else if (a.category === 'student') {
    checks.push(
      a.studentStatus === 'enrolled'
        ? {
            label: '대학생 상태',
            status: 'met',
            detail: '재학·입복학 예정으로 입력했어요. 인정 대학과 증빙은 원문을 확인해 주세요.',
          }
        : unknown(
            '대학생 상태',
            a.studentStatus === 'jobseeker'
              ? '취업준비생의 졸업·중퇴 시점 등은 이번 버전에서 별도 확인이 필요해요.'
              : '재학 상태를 선택해 주세요.',
          ),
    );
  } else checks.push(unknown('신청 계층', '대학생 또는 청년을 선택해 주세요.'));
  const limit = criteria.baseLimits.incomeMonthlyByAssessedHouseholdSize[a.householdSize];
  const income = money(a.income),
    assets = money(a.assets);
  const adjusted = a.children !== 'no' || !basisSupported;
  const scopeOK = a.scopeConfirmed === 'yes';
  checks.push(
    !basisSupported
      ? unknown('월평균 소득', '선택한 기준일에 적용할 금액 기준이 준비되지 않았어요.')
      : !scopeOK || !limit || income === null
        ? unknown('월평균 소득', '공고상 평가 가구원수·소득 범위를 확인하고 금액을 입력해 주세요.')
        : adjusted
          ? unknown(
              '월평균 소득',
              '자녀 가산 여부를 확인해야 해요. 이번 버전은 가산을 계산하지 않아요.',
            )
          : {
              label: '월평균 소득',
              status: income <= limit ? 'met' : 'fail',
              detail: `입력 ${income.toLocaleString('ko-KR')}원 / 기본 한도 ${limit.toLocaleString('ko-KR')}원`,
            },
  );
  const category = criteria.baseLimits[a.category];
  checks.push(
    !scopeOK || !category || assets === null || adjusted
      ? unknown('총자산', '평가 대상·금액·자녀 가산 여부를 확인해 주세요.')
      : {
          label: '총자산',
          status: assets <= category.assetsMax ? 'met' : 'fail',
          detail: `입력 ${assets.toLocaleString('ko-KR')}원 / 기본 한도 ${category.assetsMax.toLocaleString('ko-KR')}원`,
        },
  );
  if (a.car === 'no')
    checks.push({
      label: '자동차',
      status: 'met',
      detail: '평가 대상 자동차가 없다고 입력했어요.',
    });
  else if (a.car === 'yes' && a.category === 'student')
    checks.push({
      label: '자동차',
      status: 'fail',
      detail: '대학생 계층은 가액 산출대상 자동차를 소유하지 않아야 해요.',
    });
  else {
    const car = money(a.carValue);
    checks.push(
      a.car !== 'yes' || a.category !== 'youth' || !scopeOK || car === null || adjusted
        ? unknown('자동차', '자동차 보유·평가가액·가산 여부를 확인해 주세요.')
        : {
            label: '자동차',
            status: car <= category.carValueMax ? 'met' : 'fail',
            detail: `평가가액 ${car.toLocaleString('ko-KR')}원 / 기본 한도 ${category.carValueMax.toLocaleString('ko-KR')}원`,
          },
    );
  }
  return {
    checks,
    status: checks.some((c) => c.status === 'fail')
      ? 'fail'
      : checks.some((c) => c.status === 'review')
        ? 'review'
        : 'met',
    general: includeRegion ? generalRank(a) : { rank: null, skipped: true },
    priority: includeRegion ? priorityRank(a) : { rank: null, skipped: true },
  };
}
