import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  HOUSING_NOTICE as notice,
  HOUSING_REGIONS,
  SEOUL_DISTRICTS,
  housingSession,
  setHousingSession,
  resetHousingSession,
  evaluateHousing,
} from '../app/housing.js';
import { Icon } from './icons.js';

const STEPS = ['기본 조건', '지역 확인', '소득·자산', '진단 결과'];
const STATUS = { met: '입력 기준 충족', fail: '미충족 항목 있음', review: '추가 확인 필요' };
function Select({ label, name, value, onChange, options, help }) {
  return (
    <label class="housing-field">
      <span>{label}</span>
      <select name={name} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        <option value="">선택해 주세요</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      {help && <small>{help}</small>}
    </label>
  );
}
const YES_NO = [
  ['yes', '예'],
  ['no', '아니요'],
  ['unknown', '잘 모르겠어요'],
];
function Money({ label, name, value, onChange, help }) {
  return (
    <label class="housing-field">
      <span>{label}</span>
      <div class="housing-money">
        <input
          name={name}
          type="number"
          inputMode="decimal"
          min="0"
          max="100000000"
          step="0.0001"
          value={value}
          placeholder="모르면 비워두세요"
          onInput={(e) => onChange(e.currentTarget.value)}
        />
        <span>만원</span>
      </div>
      {help && <small>{help}</small>}
    </label>
  );
}
function Source() {
  return (
    <details class="housing-source">
      <summary>기준 공고와 지원 범위</summary>
      <p>SH 2026년 2차 행복주택 · 공고일 2026. 8. 28. · 자료 확인 2026. 11. 30.</p>
      <p>
        접수가 끝난 공고를 활용한 진단 예시예요. 일반공급 지역 순위와 기본 조건을 확인하며,
        우선공급은 지역 조건만 비교해요. 주택형별 모집 여부·배점·중복신청·주택 소유 예외 등 최종
        조건은 원문을 확인해 주세요.
      </p>
      <p>
        자녀 가산, 사회초년생 별도 경로와 취업준비생 상세 조건은 자동 판정하지 않아요. 해당하면 추가
        확인으로 표시해요.
      </p>
      <a href={notice.sources.notice.officialUrl} target="_blank" rel="noreferrer">
        SH 공식 공고 열기 ↗
      </a>
      {' · '}
      <a href={notice.sources.notice.reviewedMirrorUrl} target="_blank" rel="noreferrer">
        대조한 공고문 사본 ↗
      </a>
    </details>
  );
}

export function HousingCheck() {
  const initial = housingSession();
  const [answers, setAnswers] = useState(initial.answers);
  const [step, setStep] = useState(initial.step);
  const heading = useRef(null);
  const moved = useRef(false);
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
  const go = (next) => {
    moved.current = true;
    setStep(next);
    setHousingSession(answers, next);
  };
  useLayoutEffect(() => {
    if (moved.current) {
      heading.current?.focus();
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
  const result = step === 3 ? evaluateHousing(answers) : null;
  return (
    <div class="housing-check">
      <div class="housing-kicker">
        <Icon name="house" size={16} />
        <span>행복주택 입주 준비</span>
        <span class="housing-example">지난 공고 예시</span>
      </div>
      <nav class="housing-steps" aria-label="자가진단 단계">
        {STEPS.map((title, i) => (
          <button
            type="button"
            key={title}
            aria-current={step === i ? 'step' : undefined}
            disabled={i > step}
            onClick={() => go(i)}
          >
            <span>{i + 1}</span>
            {title}
          </button>
        ))}
      </nav>
      <h3 ref={heading} tabIndex={-1}>
        {step === 0
          ? '내 조건부터 확인해 볼까요?'
          : step === 1
            ? '어느 지역과 연결되어 있나요?'
            : step === 2
              ? '소득과 자산을 확인해요'
              : '입력한 조건으로 확인했어요'}
      </h3>
      <p class="housing-lead">
        {step === 0
          ? '모르는 항목은 건너뛰어도 돼요. 결과에서 확인할 항목을 알려드려요.'
          : step === 1
            ? '2026년 8월 28일 당시의 거주지와 학교·소득근거지를 골라 주세요.'
            : step === 2
              ? '공고에서 정한 평가 대상의 금액이에요. 현재 통장 잔액이나 실수령액만으로 판단하지 않아요.'
              : '자가 입력에 따른 참고 결과이며, 당첨이나 최종 신청 자격을 확정하지 않아요.'}
      </p>
      {step === 0 && (
        <div class="housing-fields">
          {select(
            'notice',
            '기준 공고',
            [['sh-2026-2', 'SH 2026년 2차 행복주택 · 접수 종료']],
            '이 첫 버전은 위 공고 한 건을 지원해요.',
          )}
          {select(
            'category',
            '확인할 신청 계층',
            [
              ['student', '대학생 계층'],
              ['youth', '청년 계층'],
            ],
            '두 계층에 해당할 수 있으면 답변을 바꿔 각각 확인해 보세요.',
          )}
          {student &&
            select('studentStatus', '대학생 상태', [
              ['enrolled', '재학 중 또는 다음 학기 입학·복학 예정'],
              ['jobseeker', '졸업·중퇴 후 취업준비생'],
              ['unknown', '기타 / 잘 모르겠어요'],
            ])}
          {!student && (
            <label class="housing-field">
              <span>생년월일</span>
              <input
                name="birthDate"
                type="date"
                min="1900-01-01"
                max={notice.noticeDate}
                value={answers.birthDate}
                onInput={(e) => update('birthDate', e.currentTarget.value)}
              />
              <small>현재 나이가 아닌 공고일 기준으로 계산해요.</small>
            </label>
          )}
          {select('married', '공고일에 혼인 중이었나요?')}
          {select(
            'ownsHome',
            '공고일에 본인 소유 주택이 있었나요?',
            YES_NO,
            '분양권 등 주택 소유 판정과 예외는 공고문을 확인해 주세요.',
          )}
        </div>
      )}
      {step === 1 && (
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
      {step === 2 && (
        <>
          <p class="housing-note">
            {student
              ? '대학생 소득은 본인과 부모를 함께 확인해요. 따로 살더라도 평가 가구원수에 부모가 포함될 수 있어요. 자산은 본인 기준이에요.'
              : '청년은 세대주·세대원 여부에 따라 평가 대상이 달라져요. 주민등록상 인원수만 그대로 입력하지 마세요.'}
          </p>
          <div class="housing-fields">
            {select(
              'scopeConfirmed',
              '공고의 소득·자산 평가 대상을 확인했나요?',
              YES_NO,
              '공고문 대학생 23~25쪽, 청년 25~27쪽을 확인해 주세요. 미확인이면 금액만으로 충족을 확정하지 않아요.',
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
              help="예: 월 250만원이면 250을 입력해요."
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
        <div class="housing-result" aria-live="polite">
          <div class={`housing-verdict is-${result.status}`}>
            <Icon name={result.status === 'met' ? 'check' : 'circle-alert'} />
            <div>
              <strong>
                {result.status === 'met' ? '입력한 기본 항목은 충족해요' : STATUS[result.status]}
              </strong>
              <p>전체 자격은 공고의 나머지 조건과 증빙 심사를 확인해야 해요.</p>
            </div>
          </div>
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
          <ul class="housing-checklist">
            {result.checks.map((c) => (
              <li key={c.label}>
                <div>
                  <strong>{c.label}</strong>
                  <span class={`housing-status is-${c.status}`}>{STATUS[c.status]}</span>
                </div>
                <p>{c.detail}</p>
              </li>
            ))}
          </ul>
          <p class="housing-note">
            우선공급 배점·자녀 우선선정과 주택형별 모집 대상은 이 결과에 포함되지 않아요. 순위는
            당첨 가능성 점수가 아니에요.
          </p>
          <a class="btn" href={notice.sources.notice.officialUrl} target="_blank" rel="noreferrer">
            공식 공고에서 최종 조건 확인 <Icon name="arrow-right" size={16} />
          </a>
        </div>
      )}
      <div class="housing-navigation">
        {step > 0 && (
          <button type="button" class="btn" onClick={() => go(step - 1)}>
            {step === 3 ? '답변 수정' : '이전'}
          </button>
        )}
        {step < 3 ? (
          <button type="button" class="btn primary" onClick={() => go(step + 1)}>
            {step === 2 ? '진단 결과 보기' : '다음'}
            <Icon name="arrow-right" size={16} />
          </button>
        ) : (
          <button
            type="button"
            class="btn"
            onClick={() => {
              const fresh = resetHousingSession();
              moved.current = true;
              setAnswers(fresh.answers);
              setStep(0);
            }}
          >
            답변 지우고 다시 시작
          </button>
        )}
      </div>
      <p class="housing-privacy">
        답변은 서버·대화·배치 파일에 저장하지 않아요. 새로고침하면 사라져요.
      </p>
      <Source />
    </div>
  );
}
