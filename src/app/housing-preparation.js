// 자격 판정과 분리한 준비 안내. 항목을 바꿔도 evaluateHousing의 결과는 바뀌지 않는다.
export const PREPARATION_CHECKED_AT = '2026-12-05';

const COMMON = [
  {
    id: 'notice',
    group: '공고 확인',
    title: '모집 대상과 신청 일정 확인',
    detail: '관심 공고에서 내 계층의 모집 여부, 주택형, 접수 기간과 서류 제출 일정을 확인하세요.',
  },
  {
    id: 'documents',
    group: '공고 확인',
    title: '공고의 제출서류 목록 확인',
    detail:
      '등본·가족관계증명서 등 어떤 서류가 필요한지, 발급 기준일과 제출 방법을 공고에서 확인하세요. 이 목록만 보고 미리 발급할 필요는 없어요.',
  },
  {
    id: 'scope',
    group: '증빙 준비',
    title: '소득·자산 평가 대상 확인',
    detail: '공고에서 평가 대상 가구원, 소득·자산 범위와 정보제공 동의서의 제출 대상을 확인하세요.',
  },
];
const MOVING = [
  {
    id: 'furniture',
    group: '입주 준비',
    title: '가져갈 침대·책상 치수 재기',
    detail: '가로와 깊이를 cm로 적어 두세요. 룸꾸에서 실제 치수로 놓아 볼 때 사용해요.',
  },
  {
    id: 'drawing',
    group: '입주 준비',
    title: '도면에서 가구 자리와 출입구 살펴보기',
    detail:
      '지원 도면에서 배치를 미리 시험하세요. 실내 치수는 추정값이므로 구매·이사 전에는 현장에서 다시 재세요.',
  },
];

const STUDENT_STATUS = {
  enrolled: {
    id: 'student-enrolled',
    group: '증빙 준비',
    title: '재학·입복학 예정 증빙 확인',
    detail:
      '인정되는 대학인지, 현재 재학 또는 입·복학 예정을 어떤 서류로 증명하는지 공고에서 확인하세요.',
  },
  jobseeker: {
    id: 'student-jobseeker',
    group: '증빙 준비',
    title: '취업준비생 상세 조건과 증빙 확인',
    detail:
      '졸업·중퇴 시점과 그 밖의 취업준비생 조건, 필요한 증빙을 공고에서 확인하세요. 간편 진단에서는 이 경로를 확정하지 않아요.',
  },
  unknown: {
    id: 'student-status',
    group: '증빙 준비',
    title: '대학생·취업준비생 해당 여부 확인',
    detail: '재학·입복학 예정인지, 취업준비생인지 먼저 확인하고 해당 유형의 증빙을 살펴보세요.',
  },
};
const STUDENT_INCOME = {
  id: 'student-income',
  group: '증빙 준비',
  title: '대학생 계층의 소득 평가 범위 확인',
  detail:
    '본인과 부모의 소득을 포함하는 기준과 공고상 가구원수를 확인하세요. 자산 평가 범위와 구분해서 살펴보세요.',
};
const YOUTH = [
  {
    id: 'youth-status',
    group: '증빙 준비',
    title: '청년 해당 경로와 증빙 확인',
    detail:
      '공고일 기준 연령과 증빙을 확인하세요. 사회초년생 등 별도 경로는 근로 이력과 상세 조건을 공고에서 확인하세요.',
  },
  {
    id: 'youth-subscription',
    group: '증빙 준비',
    title: '청약저축 가입 증명 시점 확인',
    detail: '청년 계층의 가입사실 증명 시점과 제출 방법을 공고에서 확인하세요.',
  },
];
const CATEGORY = {
  id: 'category',
  group: '증빙 준비',
  title: '신청할 계층부터 확인',
  detail: '대학생·청년 중 본인에게 해당하는 계층을 고르면 그 유형의 준비 항목을 보여 드려요.',
};
const CHILDREN = {
  id: 'children',
  group: '공고 확인',
  title: '자녀 가산·우선선정 해당 여부 확인',
  detail:
    '자녀 관련 가산과 우선선정은 자동 계산하지 않아요. 해당 여부와 증빙을 관심 공고에서 확인하세요.',
};
const CAR = {
  id: 'car',
  group: '증빙 준비',
  title: '자동차 소유·평가 기준 확인',
  detail: '해당 계층의 자동차 소유 조건과 평가 대상·가액, 예외를 공고에서 확인하세요.',
};
const ALL_PREPARATION_ITEMS = [
  ...COMMON,
  CATEGORY,
  ...Object.values(STUDENT_STATUS),
  STUDENT_INCOME,
  ...YOUTH,
  CHILDREN,
  CAR,
  ...MOVING,
];

export function housingPreparationItems(answers = {}) {
  const items = [...COMMON];
  if (answers.category === 'student') {
    const status = ['enrolled', 'jobseeker'].includes(answers.studentStatus)
      ? STUDENT_STATUS[answers.studentStatus]
      : STUDENT_STATUS.unknown;
    items.push(status, STUDENT_INCOME);
  } else if (answers.category === 'youth') items.push(...YOUTH);
  else items.push(CATEGORY);
  if (answers.children !== 'no') items.push(CHILDREN);
  if (answers.car === 'yes') items.push(CAR);
  return [...items, ...MOVING];
}

export function housingCommonPreparationItems() {
  return [...COMMON, ...MOVING];
}

// 저장 ID에서 신청 유형이나 자격을 추정하지 않고 동일한 항목 원본만 찾는다.
export function housingSavedPreparationItems(checked = {}) {
  return ALL_PREPARATION_ITEMS.filter((item) => checked?.[item.id] === true);
}

export function housingResultFocus(result) {
  const pending = result.checks.filter((check) => check.status !== 'met');
  // 미충족부터, 그다음 미확인. 원래 항목 순서는 같은 상태 안에서 유지한다.
  const checks = [
    ...pending.filter((c) => c.status === 'fail'),
    ...pending.filter((c) => c.status === 'review'),
  ];
  return {
    title:
      result.status === 'met' ? '이제 공고의 나머지 조건을 확인하세요' : '이 항목부터 확인하세요',
    detail:
      result.status === 'met'
        ? '입력한 기본 항목에서는 미충족·미확인이 없어요. 모집 대상, 공급 순위와 증빙 심사는 신청할 공고에서 따로 확인해야 해요.'
        : result.status === 'fail'
          ? '기본 기준과 맞지 않는 항목이 있어요. 입력값을 다시 살펴보고, 공고의 예외·완화 조건도 확인하세요.'
          : '답변이나 상세 조건을 더 확인해야 해요. 아래 항목을 먼저 살펴보세요.',
    checks,
  };
}
