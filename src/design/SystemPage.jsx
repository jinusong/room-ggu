import { useEffect, useRef, useState } from 'preact/hooks';
import { Action, FilterButton, Field, Choice, StatusTag, Measure, Notice } from './components.jsx';
import { Icon } from '../ui/icons.js';
import { TYPES } from '../catalog.js';
import './tokens.css';
import './system-page.css';
import { ComponentCatalogue } from './ComponentCatalogue.jsx';
import { PatternLibrary, isPatternHash } from './PatternLibrary.jsx';

const ASSET = import.meta.env.BASE_URL;
const SECTIONS = [
  ['foundations', '기본', '색 · 글자 · 간격 · 아이콘'],
  ['components', '구성요소', '행동 · 입력 · 선택 · 알림'],
  ['patterns', '룸꾸 패턴', '공고 · 준비 · 도면'],
];
const COLORS = [
  ['canvas', '화면 바탕', '화면 전체의 바탕'],
  ['surface', '내용 표면', '폼과 정보가 놓이는 면'],
  ['surface-muted', '보조 표면', '예시와 보조 정보의 면'],
  ['border', '경계', '서로 다른 정보의 구분'],
  ['text', '본문', '제목과 읽어야 할 정보'],
  ['text-muted', '보조 글자', '출처와 부연 설명'],
  ['action', '주요 행동', '다음 단계와 현재 선택'],
  ['action-hover', '행동 가리킴', '단추에 포인터를 올렸을 때'],
  ['action-text', '행동 위 글자', '주요 행동 배경 위의 글자'],
  ['action-soft', '선택 바탕', '선택한 항목의 보조 배경'],
  ['focus', '키보드 초점', '현재 조작하는 요소의 외곽선'],
  ['control-border', '입력 경계', '입력란과 선택 요소의 경계'],
  ['measure', '직접 정한 치수', '사용자가 확인한 값의 줄자'],
  ['measure-text', '줄자 글자', '줄자 위의 값과 출처'],
  ['measure-border', '줄자 경계', '줄자와 바탕의 구분'],
  ['success', '완료', '끝난 행동과 저장 확인'],
  ['warning', '확인 필요', '진행 전 확인할 조건'],
  ['danger', '오류', '고쳐야 할 입력과 삭제'],
];
const SPACES = [
  [1, '아이콘과 글자'],
  [2, '단추 안'],
  [3, '선택지 사이'],
  [4, '작은 묶음'],
  [6, '패널 안'],
  [8, '정보 묶음'],
  [12, '구획 사이'],
];
const TYPE_ROLES = [
  ['display', '공간을 다루는 기준', '첫 화면의 제목'],
  ['title', '가구를 고르고 치수를 남기세요', '구획 제목'],
  ['body', '직접 잰 값과 초안은 구별해서 표시합니다.', '본문과 입력'],
  ['label', '가로 · 깊이 · 높이', '단추와 항목 이름'],
  ['caption', '가구 치수는 cm로 표시', '출처와 보조 설명'],
];
const DEMO_KEY = 'room-ggu-design-guide-example-v1';
const furnitureKeys = ['desk', 'chair', 'shelf'];
const formatDims = (dims) => `${dims[0]} × ${dims[2]} × ${dims[1]} cm`;
const widthError = (value) => {
  if (!value.trim()) return '가로를 cm 단위로 입력해 주세요.';
  const number = Number(value);
  if (!Number.isFinite(number) || number < 20 || number > 400)
    return '이 예시에서는 20~400cm로 입력해 주세요.';
  return '';
};

function SectionHeading({ title, children }) {
  return (
    <div class="sg-section-heading">
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
    </div>
  );
}
function Specimen({ title, component, note, children, className = '' }) {
  return (
    <section class={`sg-specimen ${className}`}>
      <div class="sg-specimen-heading">
        <h3>
          {title}
          {component && <code class="sg-component-name">{component}</code>}
        </h3>
        {note && <p>{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Foundations({ theme, setTheme }) {
  const [values, setValues] = useState({});
  const sectionRef = useRef(null);
  useEffect(() => {
    const style = getComputedStyle(sectionRef.current);
    const names = [
      ...COLORS.map(([name]) => name),
      ...SPACES.map(([step]) => `space-${step}`),
      ...TYPE_ROLES.map(([role]) => `type-${role}`),
      'font',
      'mono',
      'radius-sm',
      'radius-md',
      'radius-lg',
      'control-height',
      'ring-width',
    ];
    setValues(
      Object.fromEntries(
        names.map((name) => [name, style.getPropertyValue(`--rg-${name}`).trim()]),
      ),
    );
  }, [theme]);

  return (
    <section id="foundations" class="sg-main-section" ref={sectionRef}>
      <SectionHeading title="기본">
        차분한 바탕 위에 행동과 치수의 의미를 분명히 남깁니다.
      </SectionHeading>
      <div class="sg-theme-bar">
        <div>
          <h3>같은 역할, 두 가지 바탕</h3>
          <p>테마를 바꾸면 이 가이드의 표면과 실제 구성요소가 함께 바뀝니다.</p>
        </div>
        <div class="sg-theme-switch" aria-label="가이드 테마">
          <FilterButton selected={theme === 'workshop'} onClick={() => setTheme('workshop')}>
            작업실
          </FilterButton>
          <FilterButton selected={theme === 'guide'} onClick={() => setTheme('guide')}>
            주거 안내
          </FilterButton>
        </div>
      </div>
      <Specimen
        title="색의 역할"
        note="색 이름 대신 쓰임을 정합니다. 노랑은 직접 정한 치수에, 파랑은 행동과 선택에 씁니다."
      >
        <div class="sg-color-grid">
          {COLORS.map(([token, label, usage]) => (
            <div class="sg-color-item" key={token}>
              <div
                class="sg-color-swatch"
                style={{ background: `var(--rg-${token})` }}
                aria-hidden="true"
              />
              <div>
                <strong>{label}</strong>
                <code>--rg-{token}</code>
                <span class="sg-color-value">{values[token] || '—'}</span>
                <small>{usage}</small>
              </div>
            </div>
          ))}
        </div>
        <p class="sg-footnote">
          오류·완료·주의는 색과 문구를 함께 표시합니다. 초점은 외곽선, 선택은 채움과 표시로
          구별합니다.
        </p>
      </Specimen>
      <Specimen title="글자" note="제목은 짧게, 설명은 충분히. 숫자는 같은 폭으로 정렬합니다.">
        <div class="sg-type-list">
          {TYPE_ROLES.map(([role, sample, usage]) => (
            <div class="sg-type-row" key={role}>
              <div>
                <code>--rg-type-{role}</code>
                <small>
                  {usage} · {values[`type-${role}`]}
                </small>
              </div>
              <p style={{ fontSize: `var(--rg-type-${role})` }}>{sample}</p>
            </div>
          ))}
        </div>
        <div class="sg-font-note">
          <span>
            본문 <strong>Pretendard</strong>
            <code>--rg-font</code>
          </span>
          <span>
            수치와 토큰 <strong class="sg-mono">120 × 60 × 74 cm</strong>
            <code>--rg-mono</code>
          </span>
        </div>
      </Specimen>
      <div class="sg-paired-specimens">
        <Specimen
          title="간격"
          note="4px를 기준으로 관련된 정보는 가깝게, 서로 다른 묶음은 넓게 둡니다."
        >
          <div class="sg-spacing-list">
            {SPACES.map(([step, usage]) => (
              <div class="sg-spacing-row" key={step}>
                <code>space-{step}</code>
                <span class="sg-spacing-bar" style={{ width: `var(--rg-space-${step})` }} />
                <span class="sg-mono">{values[`space-${step}`]}</span>
                <small>{usage}</small>
              </div>
            ))}
          </div>
        </Specimen>
        <Specimen
          title="아이콘과 모서리"
          note="Lucide 선형 아이콘을 씁니다. 아이콘만 있는 행동에는 이름을 붙입니다."
        >
          <div class="sg-icon-list">
            {[
              ['ruler', '치수'],
              ['plus', '추가'],
              ['square-pen', '편집'],
              ['check', '완료'],
              ['trash-2', '삭제'],
            ].map(([name, label]) => (
              <div key={name}>
                <Icon name={name} size={24} />
                <span>{label}</span>
              </div>
            ))}
          </div>
          <div class="sg-radius-list">
            {['sm', 'md', 'lg'].map((size) => (
              <div key={size}>
                <span style={{ borderRadius: `var(--rg-radius-${size})` }} />
                <code>radius-{size}</code>
                <small>{values[`radius-${size}`]}</small>
              </div>
            ))}
          </div>
          <p class="sg-footnote">
            조작 높이 <code>--rg-control-height</code> {values['control-height']} · 초점 두께{' '}
            {values['ring-width']}
          </p>
        </Specimen>
      </div>
    </section>
  );
}

function ComponentExamples() {
  const [actionMessage, setActionMessage] = useState('단추를 누르면 이곳에 결과가 남습니다.');
  const [category, setCategory] = useState('all');
  const [sampleWidth, setSampleWidth] = useState('');
  const [sampleError, setSampleError] = useState('');
  const [sampleMessage, setSampleMessage] = useState('');
  const [noticeState, setNoticeState] = useState('filled');
  const sampleRef = useRef(null);
  const sampleSubmit = (event) => {
    event.preventDefault();
    const error = widthError(sampleWidth);
    setSampleError(error);
    if (error) {
      sampleRef.current?.focus();
      setSampleMessage('');
      return;
    }
    setSampleMessage(`가로 ${Number(sampleWidth)}cm를 이 예시에 반영했어요.`);
  };
  const filtered =
    category === 'all'
      ? furnitureKeys
      : furnitureKeys.filter((key) => TYPES[key].category === category);

  return (
    <section id="components" class="sg-main-section">
      <SectionHeading title="구성요소">
        같은 부품을 쓰고, 상태가 바뀌면 결과를 가까이 알립니다.
      </SectionHeading>
      <ComponentCatalogue />

      <Specimen
        title="행동"
        component="Action"
        note="주요 행동은 한 묶음에 하나만 둡니다. 포인터를 올리거나 Tab으로 이동해 상태를 확인하세요."
      >
        <div class="sg-action-examples">
          <div>
            <Action variant="primary" onClick={() => setActionMessage('치수의 출처를 확인했어요.')}>
              메모 남기기 <Icon name="check" size={16} />
            </Action>
            <small>주요 행동 · primary</small>
          </div>
          <div>
            <Action
              variant="secondary"
              onClick={() => setActionMessage('단추를 누르면 이곳에 결과가 남습니다.')}
            >
              초기화
            </Action>
            <small>보조 행동 · secondary</small>
          </div>
          <div>
            <Action variant="quiet" href="#foundations">
              기본 다시 보기 <Icon name="arrow-right" size={16} />
            </Action>
            <small>가벼운 행동 · quiet</small>
          </div>
          <div>
            <Action variant="danger" onClick={() => setActionMessage('')}>
              <Icon name="trash-2" size={16} /> 메모 지우기
            </Action>
            <small>삭제 · danger</small>
          </div>
          <div>
            <Action variant="primary" disabled>
              저장 중
            </Action>
            <small>실행 불가 · disabled</small>
          </div>
        </div>
        <p class="sg-demo-feedback" role="status">
          <Icon name="corner-down-right" size={16} />
          {actionMessage || '예시 메모가 비어 있어요.'}
        </p>
        <div class="sg-state-notes">
          <span>
            기본 <small>이름으로 행동 설명</small>
          </span>
          <span>
            가리킴 <small>배경과 경계 변화</small>
          </span>
          <span>
            키보드 초점 <small>바깥쪽 3px 외곽선</small>
          </span>
          <span>
            실행 불가 <small>동작 중단과 이유 표시</small>
          </span>
        </div>
      </Specimen>
      <div class="sg-paired-specimens">
        <Specimen
          title="입력과 오류"
          component="Field"
          note="입력 중에는 기다립니다. 입력란을 떠나거나 적용할 때 검사합니다."
        >
          <form noValidate onSubmit={sampleSubmit} class="sg-sample-form">
            <Field
              label="가구 가로"
              help="예시 입력 범위 20~400cm · 단위는 cm입니다."
              error={sampleError}
            >
              {({ id, describedBy, invalid }) => (
                <div class="sg-unit-input">
                  <input
                    id={id}
                    ref={sampleRef}
                    value={sampleWidth}
                    type="number"
                    min="20"
                    max="400"
                    step="any"
                    required
                    inputMode="decimal"
                    placeholder="예: 120"
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    onInput={(event) => {
                      const value = event.currentTarget.value;
                      setSampleWidth(value);
                      setSampleMessage('');
                      if (sampleError) setSampleError(widthError(value));
                    }}
                    onBlur={() => {
                      if (sampleWidth || sampleError) setSampleError(widthError(sampleWidth));
                    }}
                  />
                  <span>cm</span>
                </div>
              )}
            </Field>
            <Action variant="primary" type="submit">
              예시에 적용
            </Action>
            <p class="sg-form-status" role="status">
              {sampleMessage || '값을 비운 채 적용하면 오류와 복구 경로를 확인합니다.'}
            </p>
          </form>
        </Specimen>
        <Specimen
          title="필터와 선택"
          component="FilterButton"
          note="선택한 항목은 채움과 눌림 상태로 알립니다. 목록도 함께 바뀝니다."
        >
          <div class="sg-filter-row" aria-label="가구 예시 분류">
            {[
              ['all', '전체'],
              ['work', '작업'],
              ['storage', '수납'],
              ['bedroom', '침실'],
            ].map(([value, label]) => (
              <FilterButton
                key={value}
                selected={category === value}
                onClick={() => setCategory(value)}
              >
                {label}
              </FilterButton>
            ))}
          </div>
          <div class="sg-filter-result" role="status">
            {filtered.length ? (
              filtered.map((key) => (
                <div key={key}>
                  <Icon name={TYPES[key].icon} size={20} />
                  <strong>{TYPES[key].name}</strong>
                  <span class="sg-mono">{formatDims(TYPES[key].dims)}</span>
                </div>
              ))
            ) : (
              <Notice
                tone="neutral"
                title="이 예시에는 침실 가구가 없어요"
                action={
                  <Action variant="secondary" onClick={() => setCategory('all')}>
                    전체 보기
                  </Action>
                }
              >
                전체를 누르면 책상, 의자, 책장을 다시 봅니다.
              </Notice>
            )}
          </div>
          <p class="sg-footnote">기존 룸꾸 카탈로그에서 가져온 치수 초안입니다.</p>
        </Specimen>
      </div>
      <Specimen
        title="상태와 안내"
        component="StatusTag · Notice"
        note="일어난 일과 다음 행동을 함께 적습니다. 오류를 빈 화면으로 대신하지 않습니다."
      >
        <div class="sg-status-examples">
          <StatusTag tone="neutral">초안</StatusTag>
          <StatusTag tone="info">선택됨</StatusTag>
          <StatusTag tone="success">저장 완료</StatusTag>
          <StatusTag tone="warning">확인 필요</StatusTag>
          <StatusTag tone="danger">입력 오류</StatusTag>
        </div>
        <div class="sg-filter-row sg-notice-switch" aria-label="안내 상태 예시">
          {[
            ['filled', '채워짐'],
            ['loading', '준비 중'],
            ['empty', '비어 있음'],
            ['error', '오류'],
            ['edge', '긴 내용'],
          ].map(([value, label]) => (
            <FilterButton
              key={value}
              selected={noticeState === value}
              onClick={() => setNoticeState(value)}
            >
              {label}
            </FilterButton>
          ))}
        </div>
        <div class="sg-notice-preview" aria-live="polite">
          {noticeState === 'filled' && (
            <Notice tone="success" title="치수를 확인했어요">
              확인한 값은 줄자 표시로 남깁니다. 새로 고른 초안과 구별해서 읽으세요.
            </Notice>
          )}
          {noticeState === 'loading' && (
            <Notice
              tone="info"
              title="모델을 준비하는 중이에요"
              action={
                <Action variant="secondary" onClick={() => setNoticeState('filled')}>
                  준비 예시 끝내기
                </Action>
              }
            >
              준비 중인 화면 예시입니다. 기다리는 이유와 그만둘 길을 같은 자리에 둡니다.
            </Notice>
          )}
          {noticeState === 'empty' && (
            <Notice
              tone="neutral"
              title="아직 고른 가구가 없어요"
              action={
                <Action variant="primary" href="#patterns">
                  가구 골라 보기
                </Action>
              }
            >
              아래 예시에서 가구를 고르면 치수를 확인하고 저장합니다.
            </Notice>
          )}
          {noticeState === 'error' && (
            <Notice
              tone="danger"
              title="이 예시의 준비를 끝내지 못했어요"
              action={
                <Action variant="secondary" onClick={() => setNoticeState('filled')}>
                  다시 시도
                </Action>
              }
            >
              입력한 값은 남겨 둡니다. 다시 시도하면 완료 예시로 돌아갑니다.
            </Notice>
          )}
          {noticeState === 'edge' && (
            <Notice tone="warning" title="문 앞 통로와 가구의 실제 크기를 한 번 더 확인해 주세요">
              배치 초안에 표시한 치수와 실제 가구의 치수가 다르면 통로가 좁아질 수 있어요. 긴 안내가
              들어와도 글자를 자르지 않고 다음 줄로 이어서 표시합니다. 도면에서 추정한 값은 실측값과
              구별해 안내합니다.
            </Notice>
          )}
        </div>
      </Specimen>
    </section>
  );
}

function FurnitureExample() {
  const [selected, setSelected] = useState('desk');
  const [patternWidth, setPatternWidth] = useState(String(TYPES.desk.dims[0]));
  const [patternError, setPatternError] = useState('');
  const [recorded, setRecorded] = useState(false);
  const [saveState, setSaveState] = useState('empty');
  const [failedAction, setFailedAction] = useState('save');
  const [saved, setSaved] = useState(null);
  const patternRef = useRef(null);
  useEffect(() => {
    try {
      const item = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
      if (
        item &&
        furnitureKeys.includes(item.type) &&
        Number.isFinite(item.width) &&
        item.width >= 20 &&
        item.width <= 400
      ) {
        setSaved(item);
        setSaveState('saved');
      }
    } catch {
      /* All examples remain usable when browser storage is unavailable. */
    }
  }, []);

  const selectFurniture = (type) => {
    setSelected(type);
    setPatternWidth(String(TYPES[type].dims[0]));
    setRecorded(false);
    setPatternError('');
    setSaveState(saved ? 'saved' : 'empty');
  };
  const confirmWidth = (event) => {
    event.preventDefault();
    const error = widthError(patternWidth);
    setPatternError(error);
    if (error) {
      patternRef.current?.focus();
      return;
    }
    setRecorded(true);
  };
  const saveExample = () => {
    if (!recorded || widthError(patternWidth)) return;
    const item = { type: selected, width: Number(patternWidth), recorded };
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(item));
      setSaved(item);
      setSaveState('saved');
    } catch {
      setFailedAction('save');
      setSaveState('error');
    }
  };
  const clearExample = () => {
    try {
      localStorage.removeItem(DEMO_KEY);
      setSaved(null);
      setSaveState('empty');
    } catch {
      setFailedAction('clear');
      setSaveState('error');
    }
  };
  const selectedType = TYPES[selected];
  const displayDims = [
    Number(patternWidth) || selectedType.dims[0],
    selectedType.dims[1],
    selectedType.dims[2],
  ];

  return (
    <>
      <Specimen
        title="치수의 출처"
        component="Measure"
        note="사용자가 직접 정한 값은 노란 줄자, 아직 확인하지 않은 초안은 점선으로 표시합니다."
      >
        <div class="sg-measure-comparison">
          <div>
            <span class="sg-example-label">사용자가 입력한 값</span>
            <Measure kind="recorded">120 cm · 직접 입력</Measure>
            <p>
              입력한 값과 출처를 함께 남깁니다.
              <br />
              상담이 이 값을 임의로 덮어쓰지 않습니다.
            </p>
          </div>
          <div>
            <span class="sg-example-label">아직 확인하지 않은 값</span>
            <Measure kind="draft">120 cm · 초안</Measure>
            <p>
              기본 규격과 추정값은 확인 전 초안입니다.
              <br />
              실측이나 제품 규격으로 단정하지 않습니다.
            </p>
          </div>
        </div>
      </Specimen>
      <div class="sg-workbench">
        <div class="sg-workbench-heading">
          <div>
            <h3>가구를 고르고, 치수를 남기기</h3>
          </div>
        </div>
        <p class="sg-workbench-description">
          실제 룸꾸 카탈로그를 사용합니다. 가이드 전용 저장 공간에 남기며, 현재 배치에는 적용하지
          않습니다.
        </p>
        <div class="sg-workbench-grid">
          <div class="sg-furniture-selection">
            <h4>
              가구 고르기 <code>Choice</code>
            </h4>
            <div class="sg-furniture-choices">
              {furnitureKeys.map((key) => (
                <div
                  class={`sg-furniture-choice ${selected === key ? 'is-selected' : ''}`}
                  key={key}
                >
                  <img
                    src={`${ASSET}housing-furniture/${key}.webp`}
                    alt=""
                    width="160"
                    height="120"
                    loading="lazy"
                  />
                  <Choice
                    name="sg-furniture"
                    value={key}
                    checked={selected === key}
                    label={TYPES[key].name}
                    description={formatDims(TYPES[key].dims)}
                    onChange={() => selectFurniture(key)}
                  />
                </div>
              ))}
            </div>
            <p class="sg-footnote">
              그림은 가구 유형 안내용입니다. 치수는 제품 규격이 아닌 시뮬레이션 초안입니다.
            </p>
          </div>
          <div class="sg-dimension-editor">
            <h4>치수 확인하기</h4>
            <div class="sg-selected-summary">
              <Icon name={selectedType.icon} size={24} />
              <div>
                <strong>{selectedType.name}</strong>
                <span class="sg-mono">{formatDims(displayDims)}</span>
              </div>
            </div>
            <Measure kind={recorded ? 'recorded' : 'draft'}>
              {Number(patternWidth) || selectedType.dims[0]} cm · {recorded ? '직접 확인' : '초안'}
            </Measure>
            <form noValidate onSubmit={confirmWidth}>
              <Field
                label={`${selectedType.name} 가로`}
                help="예시 입력 범위 20~400cm · 깊이와 높이는 카탈로그 초안을 유지합니다."
                error={patternError}
              >
                {({ id, describedBy, invalid }) => (
                  <div class="sg-unit-input">
                    <input
                      id={id}
                      ref={patternRef}
                      type="number"
                      min="20"
                      max="400"
                      step="any"
                      required
                      inputMode="decimal"
                      value={patternWidth}
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      onInput={(event) => {
                        const value = event.currentTarget.value;
                        setPatternWidth(value);
                        setRecorded(false);
                        if (patternError) setPatternError(widthError(value));
                      }}
                      onBlur={() => {
                        if (patternWidth || patternError) setPatternError(widthError(patternWidth));
                      }}
                    />
                    <span>cm</span>
                  </div>
                )}
              </Field>
              <Action type="submit" variant="secondary">
                치수 직접 확인
              </Action>
            </form>
            <p class="sg-form-status" role="status">
              {recorded
                ? '이 예시에서 직접 확인한 치수로 표시했어요.'
                : '가로를 확인하면 점선이 노란 줄자 표시로 바뀝니다.'}
            </p>
          </div>
        </div>
        <div class="sg-save-example">
          <div>
            <h4>선택 남기기</h4>
            <p>저장한 가구와 출처를 이 브라우저에서 다시 봅니다.</p>
          </div>
          <div class="sg-save-actions">
            <Action
              variant="primary"
              onClick={saveExample}
              disabled={!recorded || Boolean(patternError)}
            >
              선택 저장
              <Icon name="check" size={16} />
            </Action>
            <Action
              variant="quiet"
              onClick={clearExample}
              disabled={!saved && saveState !== 'error'}
            >
              예시 기록 지우기
            </Action>
          </div>
        </div>
        <div class="sg-saved-result" aria-live="polite">
          {saveState === 'empty' && (
            <Notice tone="neutral" title="아직 저장한 예시가 없어요">
              가로를 직접 확인한 뒤 선택 저장을 누르세요.
            </Notice>
          )}
          {saveState === 'saved' && saved && (
            <Notice tone="success" title={`${TYPES[saved.type].name} 예시를 저장했어요`}>
              <Measure kind={saved.recorded ? 'recorded' : 'draft'}>
                {saved.width} cm · {saved.recorded ? '직접 확인' : '초안'}
              </Measure>
              <span class="sg-saved-note">가로 기준 · 새로고침해도 이곳에 남습니다.</span>
            </Notice>
          )}
          {saveState === 'error' && (
            <Notice
              tone="danger"
              title={
                failedAction === 'clear'
                  ? '예시 기록을 지우지 못했어요'
                  : '이 브라우저에 예시를 저장하지 못했어요'
              }
              action={
                <Action
                  variant="secondary"
                  onClick={failedAction === 'clear' ? clearExample : saveExample}
                  disabled={failedAction === 'save' && (!recorded || Boolean(patternError))}
                >
                  {failedAction === 'clear' ? '다시 지우기' : '다시 저장'}
                </Action>
              }
            >
              브라우저의 저장 공간을 확인해 주세요. 선택과 입력값은 그대로 남아 있습니다.
            </Notice>
          )}
        </div>
      </div>
      <div class="sg-usage-rules">
        <div>
          <Icon name="ruler" size={24} />
          <h3>치수는 출처와 함께</h3>
          <p>cm 단위를 생략하지 않습니다. 화면에는 가로 × 깊이 × 높이 순서로 표시합니다.</p>
        </div>
        <div>
          <Icon name="check" size={24} />
          <h3>선택은 눈과 키보드로</h3>
          <p>
            선택한 항목은 채움으로, 키보드 초점은 외곽선으로 보여 줍니다. 라디오 선택은 방향키로
            옮깁니다.
          </p>
        </div>
        <div>
          <Icon name="undo-2" size={24} />
          <h3>오류 뒤에도 입력 유지</h3>
          <p>고칠 부분과 다음 행동을 가까이 둡니다. 저장에 실패해도 입력한 값을 지우지 않습니다.</p>
        </div>
      </div>
    </>
  );
}

export function SystemPage() {
  const [theme, setTheme] = useState('workshop');
  const [current, setCurrent] = useState('foundations');
  const pageRef = useRef(null);
  useEffect(() => {
    const root = pageRef.current;
    const updateSection = () => {
      const threshold = root.getBoundingClientRect().top + 180;
      const passed = [...root.querySelectorAll('.sg-main-section')].filter(
        (section) => section.getBoundingClientRect().top <= threshold,
      );
      setCurrent(passed.at(-1)?.id || 'foundations');
    };
    root.addEventListener('scroll', updateSection, { passive: true });
    return () => root.removeEventListener('scroll', updateSection);
  }, []);
  useEffect(() => {
    const hash = location.hash.slice(1);
    const id = isPatternHash(hash) ? 'patterns' : hash;
    if (!SECTIONS.some(([sectionId]) => sectionId === id)) return;
    const frame = requestAnimationFrame(() => {
      pageRef.current.querySelector(`#${id}`)?.scrollIntoView({ block: 'start' });
      setCurrent(id);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div class="system-guide" data-rg-theme={theme} ref={pageRef}>
      <a class="sg-skip" href="#sg-content">
        본문으로 이동
      </a>
      <header class="sg-header">
        <a class="sg-brand" href={ASSET} aria-label="룸꾸 홈">
          <img src={`${ASSET}room-ggu-icon.png`} alt="" width="28" height="28" />
          <span>룸꾸</span>
          <span class="sg-brand-divider" />
          <span class="sg-brand-caption">디자인 시스템</span>
        </a>
        <a class="sg-product-link" href={ASSET}>
          룸꾸 열기 <Icon name="arrow-right" size={16} />
        </a>
      </header>
      <main id="sg-content">
        <section class="sg-hero" aria-labelledby="sg-title">
          <div class="sg-hero-copy">
            <h1 id="sg-title">
              <span>룸꾸</span> <span>디자인 시스템</span>
            </h1>
            <p class="sg-hero-description">
              공고 검색부터 가구 배치까지, 룸꾸의 화면을 만드는 부품과 패턴입니다.
            </p>
            <div class="sg-hero-actions">
              <Action href="#patterns" variant="primary">
                패턴 둘러보기 <Icon name="arrow-right" size={18} />
              </Action>
              <Action href="#components" variant="quiet">
                구성요소 보기
              </Action>
            </div>
          </div>
          <figure class="sg-hero-figure">
            <img
              src={`${ASSET}housing-room-model.webp`}
              alt="침대와 책상, 의자가 놓인 작은 방의 실내 모형"
              width="900"
              height="600"
            />
          </figure>
        </section>
        <div class="sg-body-layout">
          <aside class="sg-sidebar">
            <nav aria-label="디자인 시스템 목차">
              {SECTIONS.map(([id, label, detail]) => (
                <a
                  href={`#${id}`}
                  class={current === id ? 'is-current' : ''}
                  aria-current={current === id ? 'location' : undefined}
                  onClick={() => setCurrent(id)}
                  key={id}
                >
                  <span>
                    <strong>{label}</strong>
                    <small>{detail}</small>
                  </span>
                  <Icon name="arrow-right" size={16} />
                </a>
              ))}
            </nav>
          </aside>
          <div class="sg-content">
            <Foundations theme={theme} setTheme={setTheme} />
            <ComponentExamples />
            <PatternLibrary>
              <FurnitureExample />
            </PatternLibrary>
            <footer class="sg-footer">
              <a class="sg-brand" href={ASSET}>
                <span>룸꾸</span>
                <span class="sg-brand-caption">디자인 시스템</span>
              </a>
              <a
                class="sg-source-link"
                href="https://github.com/jinusong/room-ggu/blob/main/docs/design-system.md"
                target="_blank"
                rel="noreferrer"
              >
                구현 가이드 <Icon name="arrow-right" size={16} />
              </a>
              <a href="#sg-title">
                맨 위로 <Icon name="arrow-up" size={16} />
              </a>
            </footer>
          </div>
        </div>
      </main>
    </div>
  );
}
