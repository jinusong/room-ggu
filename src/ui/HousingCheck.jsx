import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  HOUSING_NOTICE as notice,
  HOUSING_BASE_YEAR,
  parseHousingMoney,
  HOUSING_REGIONS,
  SEOUL_DISTRICTS,
  housingSession,
  setHousingSession,
  resetHousingSession,
  evaluateHousing,
} from '../app/housing.js';
import { Icon } from './icons.js';
import { housingResultFocus } from '../app/housing-preparation.js';
import { HousingPreparationModules } from './HousingPreparationModules.jsx';
import { HousingSavedPreparation } from './HousingSavedPreparation.jsx';
import { HOUSING_FEATURES } from '../app/housing-features.js';
import { Action, Choice, Field, StatusTag } from '../design/components.jsx';
import './HousingJourney.css';

const STEPS = ['기본 조건', '소득·자산', '지역 비교', '진단 결과'];
const EDIT_FIELDS = {
  '혼인 여부': [0, 'married'],
  '본인 주택 소유': [0, 'ownsHome'],
  '청년 연령': [0, 'birthDate'],
  '대학생 상태': [0, 'studentStatus'],
  '신청 계층': [0, 'category'],
  기준일: [0, 'referenceDate'],
  청약저축: [1, 'subscription'],
  '월평균 소득': [1, 'income'],
  총자산: [1, 'assets'],
  자동차: [1, 'car'],
};
const STATUS = { met: '입력 기준 충족', fail: '미충족 항목 있음', review: '추가 확인 필요' };
const PREPARATION_LINKS = [
  {
    enabled: HOUSING_FEATURES.preparationChecklist,
    key: 'checklist',
    icon: 'list',
    label: '준비 체크리스트',
  },
  {
    enabled: HOUSING_FEATURES.furnitureBridge,
    key: 'furniture',
    icon: 'ruler',
    label: '가구 치수 메모',
  },
  {
    enabled: HOUSING_FEATURES.preparationMemo,
    key: 'memo',
    icon: 'download',
    label: '입주 준비 메모',
  },
].filter((link) => link.enabled);

function PreparationShortcuts({ headingIds }) {
  if (!PREPARATION_LINKS.length) return null;
  return (
    <nav class="housing-prep-shortcuts" aria-label="입주 준비 바로가기">
      {PREPARATION_LINKS.map(({ key, icon, label }) => (
        <button
          key={key}
          type="button"
          aria-controls={headingIds[key]}
          onClick={() => {
            const target = document.getElementById(headingIds[key]);
            target?.focus({ preventScroll: true });
            target?.scrollIntoView({ block: 'start' });
          }}
        >
          <Icon name={icon} size={16} />
          {label}
        </button>
      ))}
    </nav>
  );
}
function Select({ label, name, value, onChange, options, help }) {
  return (
    <Field
      class={`housing-field${name === 'category' ? ' housing-category-field' : ''}`}
      label={label}
      help={help}
    >
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          name={name}
          value={value}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.currentTarget.value)}
        >
          <option value="">선택해 주세요</option>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
const YES_NO = [
  ['yes', '예'],
  ['no', '아니요'],
  ['unknown', '잘 모르겠어요'],
];
function Money({ label, name, value, onChange, help }) {
  const [touched, setTouched] = useState(false);
  const amount = parseHousingMoney(value);
  const invalid = touched && value !== '' && amount === null;
  return (
    <Field
      class="housing-field"
      label={label}
      error={
        invalid
          ? '0 이상의 금액을 만원 단위로 입력해 주세요. 소수점은 네 자리까지 입력해요.'
          : undefined
      }
      help={amount !== null ? `${amount.toLocaleString('ko-KR')}원으로 비교해요.` : help}
    >
      {({ id, describedBy, invalid: fieldInvalid }) => (
        <div class="housing-money">
          <input
            id={id}
            name={name}
            type="number"
            inputMode="decimal"
            min="0"
            max="100000000"
            step="0.0001"
            value={value}
            aria-invalid={fieldInvalid}
            aria-describedby={describedBy}
            onBlur={() => setTouched(true)}
            placeholder="모르면 비워두세요"
            onInput={(e) => onChange(e.currentTarget.value)}
          />
          <span>만원</span>
        </div>
      )}
    </Field>
  );
}
function Source() {
  return (
    <details class="housing-source">
      <summary>적용 기준과 출처</summary>
      <p>
        {HOUSING_BASE_YEAR}년 행복주택 대학생·청년 기본 기준 · 공식 안내 확인 {notice.baseCheckedAt}
      </p>
      <p>
        공고를 고르지 않아도 기본 조건을 먼저 살펴볼 수 있어요. API나 계정 연결 없이 앱에 준비한
        기준으로 비교해요. 주택형별 모집 여부, 자격 완화, 주택 소유 예외와 중복신청 등은 신청할
        공고에서 확인해 주세요.
      </p>
      <p>
        자녀 가산·우선선정, 사회초년생 별도 경로, 취업준비생 상세 조건은 추가 확인으로 남겨요. 지역
        비교는 접수 종료된 SH 공고 한 건의 예시이며 현재 LH·SH 공고의 순위를 확정하지 않아요.
      </p>
      <a href={notice.sources.lhGuide.url} target="_blank" rel="noreferrer">
        LH 기본 자격 안내 ↗
      </a>
      {' · '}
      <a href={notice.sources.notice.officialUrl} target="_blank" rel="noreferrer">
        SH 지역 비교 기준 공고 ↗
      </a>
    </details>
  );
}

export function HousingCheck({ standalone = false }) {
  const sectionId = useId();
  const headingIds = {
    checklist: sectionId + '-checklist',
    furniture: sectionId + '-furniture',
    memo: sectionId + '-memo',
  };
  const initial = housingSession();
  const [answers, setAnswers] = useState(initial.answers);
  const [step, setStep] = useState(initial.step);
  const heading = useRef(null);
  const root = useRef(null);
  const focusField = useRef(null);
  const moved = useRef(false);
  const StepHeading = standalone ? 'h2' : 'h3';
  const ResultHeading = standalone ? 'h3' : 'h4';
  const update = (key, value) =>
    setAnswers((old) => {
      const next = { ...old, [key]: value };
      if (key === 'category') {
        next.activity = '';
        next.activityDistrict = '';
        next.studentStatus = '';
        for (const field of [
          'scopeConfirmed',
          'householdSize',
          'income',
          'assets',
          'car',
          'carValue',
          'subscription',
          'children',
        ])
          next[field] = '';
      }
      if (key === 'studentStatus') {
        next.activity = '';
        next.activityDistrict = '';
      }
      if (key === 'residence') next.residenceDistrict = '';
      if (key === 'activity') next.activityDistrict = '';
      setHousingSession(next, step);
      return next;
    });
  const go = (next, field = null) => {
    focusField.current = field;
    moved.current = true;
    setStep(next);
    setHousingSession(answers, next);
  };
  useLayoutEffect(() => {
    if (moved.current) {
      const field =
        focusField.current &&
        (root.current?.querySelector(`[name="${focusField.current}"]:checked`) ||
          root.current?.querySelector(`[name="${focusField.current}"]`));
      (field || heading.current)?.focus();
      focusField.current = null;
      moved.current = false;
    }
  }, [step]);
  const select = (name, label, options = YES_NO, help) => (
    <Select
      name={name}
      label={label}
      options={options}
      value={answers[name]}
      onChange={(v) => update(name, v)}
      help={help}
    />
  );
  const regionOptions = HOUSING_REGIONS.map((r) => [
    r,
    r === '서울특별시' || r === '인천광역시' ? r : `경기도 ${r}`,
  ]);
  regionOptions.push(['other', '그 외 지역']);
  const districtOptions = SEOUL_DISTRICTS.map((d) => [d, d]);
  const student = answers.category === 'student';
  const hasActivity =
    answers.category === 'youth' || (student && answers.studentStatus === 'enrolled');
  const result =
    step === 3
      ? evaluateHousing(answers, {
          mode: 'basic',
          referenceDate: answers.referenceDate,
          includeRegion: answers.compareRegion,
        })
      : null;
  const incomeLimit = notice.baseLimits.incomeMonthlyByAssessedHouseholdSize[answers.householdSize];
  const resultFocus = result && housingResultFocus(result);
  const openRegion = () => {
    const next = { ...answers, compareRegion: true };
    moved.current = true;
    setAnswers(next);
    setStep(2);
    setHousingSession(next, 2);
  };
  return (
    <div
      class={`housing-check${standalone ? ' is-standalone' : ''}${step === 3 ? ' is-result' : ''}`}
      ref={root}
    >
      <div class="housing-check-rail">
        {standalone ? (
          <div class="housing-check-intro">
            <p class="housing-check-eyebrow">대학생·청년 기본 자격</p>
            <h1>행복주택 간편 자가진단</h1>
            <p>
              내 조건을 살펴보고
              <br />
              신청 전 준비할 일을 확인하세요
            </p>
          </div>
        ) : (
          <div class="housing-kicker">
            <Icon name="house" size={16} />
            <span>행복주택 간편 자가진단</span>
            <span class="housing-example">{HOUSING_BASE_YEAR} 기본 기준</span>
          </div>
        )}
        <nav class="housing-steps" aria-label="자가진단 단계">
          {STEPS.map(
            (title, i) =>
              (i !== 2 || answers.compareRegion) && (
                <button
                  type="button"
                  key={title}
                  aria-current={step === i ? 'step' : undefined}
                  disabled={i > step}
                  onClick={() => go(i)}
                >
                  <span>{i === 3 && !answers.compareRegion ? 3 : i + 1}</span>
                  {title}
                  {i === 2 && <small>선택</small>}
                </button>
              ),
          )}
        </nav>
        {standalone && (
          <div class="housing-check-context">
            <span>{HOUSING_BASE_YEAR}년 기본 기준</span>
            <p>
              공고를 고르기 전에도 확인할 수 있어요. 최종 자격은 신청할 공고와 증빙 심사에서
              확인해요.
            </p>
            <a href={notice.sources.lhGuide.url} target="_blank" rel="noreferrer">
              LH 기본 자격 안내 <Icon name="arrow-right" size={14} />
            </a>
          </div>
        )}
      </div>
      <section class="housing-check-sheet" aria-label={STEPS[step]}>
        {step !== 3 && (
          <>
            {standalone && (
              <p class="housing-stage-caption">
                {step === 2 ? '선택 항목' : `${step + 1}단계`} · {STEPS[step]}
              </p>
            )}
            <StepHeading class="housing-stage-title" ref={heading} tabIndex={-1}>
              {step === 0
                ? '어느 계층으로 신청하나요?'
                : step === 2
                  ? 'SH 공고의 지역 순위도 살펴볼까요?'
                  : '소득과 자산을 확인해요'}
            </StepHeading>
            <p class="housing-lead">
              {step === 0
                ? '대학생·청년 중 확인할 계층을 골라 주세요. 모르는 항목은 비워 두어도 돼요.'
                : step === 2
                  ? '접수가 끝난 SH 2026년 2차 공고의 예시 비교예요. 2026년 8월 28일 당시의 정보를 선택해 주세요.'
                  : '공고에서 정한 평가 대상의 금액이에요. 현재 통장 잔액이나 실수령액만으로 판단하지 않아요.'}
            </p>
          </>
        )}
        {step === 0 && (
          <div class="housing-fields">
            {standalone ? (
              <fieldset class="housing-category-choice">
                <legend>확인할 신청 계층</legend>
                <div class="housing-category-options">
                  {[
                    ['student', '대학생 계층', '재학·입학·복학 예정, 취업준비생'],
                    ['youth', '청년 계층', '나이·소득 등 청년 기준 확인'],
                  ].map(([value, label, detail]) => (
                    <Choice
                      key={value}
                      name="category"
                      value={value}
                      label={label}
                      description={detail}
                      checked={answers.category === value}
                      onChange={() => update('category', value)}
                    />
                  ))}
                </div>
                <div class="housing-category-help">
                  <p>두 계층에 해당하면 답변을 바꿔 각각 확인해 보세요.</p>
                  <Action
                    variant="quiet"
                    type="button"
                    disabled={!answers.category}
                    onClick={() => update('category', '')}
                  >
                    선택 해제
                  </Action>
                </div>
              </fieldset>
            ) : (
              select(
                'category',
                '확인할 신청 계층',
                [
                  ['student', '대학생 계층'],
                  ['youth', '청년 계층'],
                ],
                '두 계층에 해당할 수 있으면 답변을 바꿔 각각 확인해 보세요.',
              )
            )}
            {student &&
              select('studentStatus', '대학생 상태', [
                ['enrolled', '재학 중 또는 다음 학기 입학·복학 예정'],
                ['jobseeker', '졸업·중퇴 후 취업준비생'],
                ['unknown', '기타 / 잘 모르겠어요'],
              ])}
            <Field
              class="housing-field"
              label="기본 조건을 확인할 기준일"
              help={`기본값은 오늘이에요. 실제 신청할 때는 모집공고일로 바꿔 주세요. ${HOUSING_BASE_YEAR}년 기준을 지원해요.`}
            >
              {({ id, describedBy }) => (
                <input
                  id={id}
                  name="referenceDate"
                  type="date"
                  value={answers.referenceDate}
                  aria-describedby={describedBy}
                  onInput={(e) => update('referenceDate', e.currentTarget.value)}
                />
              )}
            </Field>
            {!student && (
              <Field
                class="housing-field"
                label="생년월일"
                help="위에서 선택한 기준일로 만 나이를 계산해요."
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    name="birthDate"
                    type="date"
                    min="1900-01-01"
                    max={answers.referenceDate || undefined}
                    value={answers.birthDate}
                    aria-describedby={describedBy}
                    onInput={(e) => update('birthDate', e.currentTarget.value)}
                  />
                )}
              </Field>
            )}
            {select('married', '기준일에 혼인 중이었나요?')}
            {select(
              'ownsHome',
              '기준일에 본인 소유 주택이 있었나요?',
              YES_NO,
              '분양권 등 주택 소유 판정과 예외는 공고문을 확인해 주세요.',
            )}
          </div>
        )}
        {step === 2 && (
          <div class="housing-fields">
            {select('residence', '주민등록상 거주 지역', regionOptions)}
            {answers.residence === '서울특별시' &&
              select('residenceDistrict', '거주 자치구', districtOptions)}
            {hasActivity &&
              select(
                'activity',
                student ? '실제 재학할 대학 캠퍼스 지역' : '공고상 인정되는 소득근거지',
                student ? regionOptions : [...regionOptions, ['none', '소득근거지 없음']],
                student
                  ? '대학 본부가 아닌 실제 캠퍼스 위치를 선택해 주세요.'
                  : '퇴직한 경우 과거 직장으로 판단하지 마세요. 인정 여부가 불명확하면 비워 주세요.',
              )}
            {hasActivity &&
              answers.activity === '서울특별시' &&
              select(
                'activityDistrict',
                student ? '대학 캠퍼스 자치구' : '소득근거지 자치구',
                districtOptions,
              )}
            {select(
              'targetDistrict',
              '관심 단지가 위치한 서울 자치구',
              districtOptions,
              '선택한 구를 기준으로 우선공급 지역 요건만 비교해요. 단지별 모집 여부는 원문에서 확인해 주세요.',
            )}
          </div>
        )}
        {step === 1 && (
          <>
            <p class="housing-note">
              {student
                ? '대학생 소득은 본인과 부모를 함께 확인해요. 따로 살더라도 평가 가구원수에 부모가 포함될 수 있어요. 자산은 본인 기준이에요.'
                : '청년은 세대주·세대원 여부에 따라 평가 대상이 달라져요. 주민등록상 인원수만 그대로 입력하지 마세요.'}
            </p>
            <details class="housing-source housing-scope-help">
              <summary>누구의 소득·자산을 입력하나요?</summary>
              <p>
                대학생은 소득에 본인과 부모를 함께 포함하고, 총자산은 본인 기준으로 확인해요. 부모와
                따로 살아도 평가 가구원수에 부모가 포함될 수 있어요.
              </p>
              <p>
                청년이 세대원이거나 단독세대주라면 본인 기준이에요. 가족과 함께 사는 세대주라면
                공고가 정한 무주택세대구성원 범위를 확인해야 해요.
              </p>
              <p>
                소득은 세전 평가 기준이며, 자산은 보증금·금융자산·공고에서 인정하는 부채 등을
                반영해요. 범위가 불명확하면 ‘잘 모르겠어요’로 남겨도 돼요.
              </p>
              <a href={notice.sources.lhGuide.url} target="_blank" rel="noreferrer">
                공식 평가 범위 확인 ↗
              </a>
            </details>
            <div class="housing-fields">
              {select(
                'scopeConfirmed',
                '공고의 소득·자산 평가 대상을 확인했나요?',
                YES_NO,
                '대학생 소득은 본인·부모, 청년은 세대주 여부에 따라 범위가 달라져요. 아래 설명에서 확인해 주세요.',
              )}
              {select(
                'householdSize',
                '공고 기준 소득 평가 가구원수',
                [1, 2, 3, 4, 5]
                  .map((n) => [String(n), `${n}인`])
                  .concat([['other', '6인 이상 / 별도 확인']]),
              )}
              <Money
                name="income"
                label={student ? '본인·부모 합산 월평균 소득' : '평가 대상 월평균 소득'}
                value={answers.income}
                onChange={(v) => update('income', v)}
                help={
                  incomeLimit
                    ? `예: 월 250만원 → 250. 선택한 가구원수의 기본 한도는 ${incomeLimit.toLocaleString('ko-KR')}원이에요.`
                    : '예: 월 250만원이면 250을 입력해요.'
                }
              />
              <Money
                name="assets"
                label={student ? '본인 총자산 평가액' : '평가 대상 총자산 평가액'}
                value={answers.assets}
                onChange={(v) => update('assets', v)}
                help="예금·보증금·부채 등 공고의 자산 산정 기준을 적용해요."
              />
              {select(
                'car',
                '가액 산출대상 자동차를 보유하고 있나요?',
                YES_NO,
                '자동차 평가 범위와 제외 차량은 공고문을 확인해 주세요.',
              )}
              {answers.car === 'yes' && !student && (
                <Money
                  name="carValue"
                  label="자동차 평가가액"
                  value={answers.carValue}
                  onChange={(v) => update('carValue', v)}
                  help="구매가격이 아닌 공고상 차량 기준가액이에요."
                />
              )}
              {!student &&
                select('subscription', '입주 전 청약저축 가입사실을 증명할 수 있나요?', [
                  ['yes', '이미 가입했거나 입주 전 가입 예정'],
                  ['no', '가입·증명할 수 없음'],
                  ['unknown', '잘 모르겠어요'],
                ])}
              {select(
                'children',
                '자녀 가산·자녀 우선선정 확인이 필요한가요?',
                [
                  ['no', '자녀 없음 / 해당 없음'],
                  ['yes', '자녀 있음 / 태아·입양 포함'],
                  ['unknown', '잘 모르겠어요'],
                ],
                '자녀 관련 가산과 우선선정은 이 버전에서 추가 확인으로 남겨요.',
              )}
            </div>
          </>
        )}
        {result && (
          <div class="housing-result">
            <div class={`housing-verdict is-${result.status}`}>
              <Icon name={result.status === 'met' ? 'check' : 'circle-alert'} />
              <div>
                {standalone && <p class="housing-stage-caption">진단 결과</p>}
                <StepHeading class="housing-stage-title" ref={heading} tabIndex={-1}>
                  {result.status === 'met' ? '입력한 기본 항목은 충족해요' : STATUS[result.status]}
                </StepHeading>
                <p>
                  입력한 답변으로 본 기본 조건이에요. 최종 신청 자격은 모집공고와 증빙 심사에서
                  확인해요.
                </p>
              </div>
            </div>
            <p class="housing-result-basis">
              기본 조건 기준일 {answers.referenceDate || '미입력'} · {HOUSING_BASE_YEAR}년 기본 기준
            </p>
            <PreparationShortcuts headingIds={headingIds} />
            <div class="housing-counts" aria-label="항목별 확인 현황">
              {['met', 'review', 'fail'].map((status) => (
                <div key={status}>
                  <span>
                    {status === 'met' ? '충족' : status === 'review' ? '추가 확인' : '미충족'}
                  </span>
                  <strong>
                    {result.checks.filter((c) => c.status === status).length}
                    <small>개</small>
                  </strong>
                </div>
              ))}
            </div>
            <section class="housing-result-focus" aria-label="결과 해석과 먼저 확인할 항목">
              <ResultHeading>{resultFocus.title}</ResultHeading>
              <p>{resultFocus.detail}</p>
              {resultFocus.checks.length > 0 && (
                <ul>
                  {resultFocus.checks.map((check) => (
                    <li key={check.label}>
                      {EDIT_FIELDS[check.label] ? (
                        <button type="button" onClick={() => go(...EDIT_FIELDS[check.label])}>
                          <span>{check.label}</span>
                          <span>
                            {check.status === 'fail' ? '미충족' : '추가 확인'}{' '}
                            <Icon name="arrow-right" size={14} />
                          </span>
                        </button>
                      ) : (
                        <span>{check.label} · 추가 확인</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {answers.compareRegion ? (
              <>
                <p class="housing-note">
                  아래 순위는 SH 2026년 2차 공고 · 2026. 8. 28. 기준 지역 비교 예시예요. 다른
                  공고에는 그대로 적용하지 않아요.
                </p>
                <div class="housing-ranks">
                  {[
                    ['일반공급 지역 순위', result.general],
                    ['우선공급 지역 조건', result.priority],
                  ].map(([label, rank]) => (
                    <section key={label}>
                      <span>{label}</span>
                      <strong>
                        {rank.rank
                          ? `${rank.rank}순위`
                          : rank.outside
                            ? '지역 요건 해당 없음'
                            : '확인 필요'}
                      </strong>
                      <p>{rank.detail}</p>
                      {result.status !== 'met' && (
                        <small>기본 자격 충족을 전제로 한 지역 비교예요.</small>
                      )}
                    </section>
                  ))}
                </div>
              </>
            ) : (
              <Action variant="secondary" class="housing-region-link" onClick={openRegion}>
                SH 지역 순위도 비교해 보기 <Icon name="arrow-right" size={16} />
              </Action>
            )}
            {standalone && <h3 class="housing-result-section-title">항목별 확인 결과</h3>}
            <ul class="housing-checklist">
              {result.checks.map((c) => (
                <li key={c.label}>
                  <div>
                    <strong>{c.label}</strong>
                    <StatusTag
                      tone={
                        c.status === 'met' ? 'success' : c.status === 'fail' ? 'danger' : 'warning'
                      }
                    >
                      {STATUS[c.status]}
                    </StatusTag>
                  </div>
                  <p>{c.detail}</p>
                  {c.status !== 'met' && EDIT_FIELDS[c.label] && (
                    <button
                      type="button"
                      class="link housing-edit-answer"
                      onClick={() => go(...EDIT_FIELDS[c.label])}
                      aria-label={`${c.label} 답변 수정`}
                    >
                      이 항목 확인하기 <Icon name="arrow-right" size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <div class="housing-preparation-area">
              {standalone && PREPARATION_LINKS.length > 0 && (
                <h3 class="housing-result-section-title">입주 전 준비하기</h3>
              )}
              <HousingPreparationModules
                answers={answers}
                result={result}
                headingIds={headingIds}
              />
            </div>
            {answers.compareRegion && (
              <p class="housing-note">
                우선공급 배점·자녀 우선선정과 주택형별 모집 대상은 이 결과에 포함되지 않아요. 순위는
                당첨 가능성 점수가 아니에요.
              </p>
            )}
            <Action
              variant="secondary"
              href={notice.sources.lhGuide.url}
              target="_blank"
              rel="noreferrer"
            >
              공식 기본 자격 안내 확인 <Icon name="arrow-right" size={16} />
            </Action>
          </div>
        )}
        <div class="housing-navigation">
          {step > 0 && (
            <Action
              variant="secondary"
              type="button"
              onClick={() => go(step === 3 ? 1 : step === 2 ? 1 : 0)}
            >
              {step === 3 ? '답변 수정' : '이전'}
            </Action>
          )}
          {step === 0 && (
            <Action variant="primary" onClick={() => go(1)}>
              다음 <Icon name="arrow-right" size={16} />
            </Action>
          )}
          {step === 1 && (
            <>
              <Action variant="secondary" onClick={openRegion}>
                지역 순위도 확인
              </Action>
              <Action variant="primary" onClick={() => go(3)}>
                기본 결과 보기 <Icon name="arrow-right" size={16} />
              </Action>
            </>
          )}
          {step === 2 && (
            <Action variant="primary" onClick={() => go(3)}>
              진단 결과 보기 <Icon name="arrow-right" size={16} />
            </Action>
          )}
          {step === 3 && (
            <Action
              variant="quiet"
              type="button"
              onClick={() => {
                const fresh = resetHousingSession();
                moved.current = true;
                setAnswers(fresh.answers);
                setStep(0);
              }}
            >
              답변 지우고 다시 시작
            </Action>
          )}
        </div>
        {step === 0 && <HousingSavedPreparation />}
        <p class="housing-privacy">
          답변은 서버·대화·배치 파일에 저장하지 않아요. 새로고침하면 사라져요.
        </p>
        <Source />
      </section>
    </div>
  );
}
