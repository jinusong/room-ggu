import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.js';
import { Action, Choice } from './components.jsx';
import { StepNav } from './task-components.jsx';
import { NoticeSearch, NoNoticeMatches } from '../ui/NoticeSearch.jsx';
import { ReviewList } from '../ui/ReviewList.jsx';
import { PreparationItems } from '../ui/PreparationItems.jsx';
import { PlanComparison } from '../ui/PlanComparison.jsx';
import { PlanInfoDialog } from '../ui/PlanInfoDialog.jsx';
import { housingCommonPreparationItems } from '../app/housing-preparation.js';
import { HOUSING_PLANS, S12_NOTICE_ID } from '../app/housing-plans.js';
import './pattern-library.css';

const PLANS = HOUSING_PLANS.filter(
  (plan) =>
    plan.noticeId === S12_NOTICE_ID &&
    plan.sourceKind === 'official-drawing' &&
    plan.variant === 'default',
);
const PATTERNS = [
  { id: 'measure', name: '치수 기록', icon: 'ruler', parts: 'Measure · Choice' },
  {
    id: 'search',
    name: '공고 찾기',
    icon: 'search',
    parts: 'SearchField · ScopeBar',
    note: '검색어와 도면 필터를 함께 쓰고, 결과가 없으면 조건을 하나씩 풀어 보세요.',
  },
  {
    id: 'steps',
    name: '단계 이동',
    icon: 'rows-3',
    parts: 'StepNav',
    note: '다음 단계로 이동한 뒤 이전 질문으로 돌아가 선택한 답을 확인하세요.',
  },
  {
    id: 'review',
    name: '결과에서 수정',
    icon: 'square-pen',
    parts: 'ReviewRow · ScopeBar',
    note: '확인할 항목을 골라 해당 답변을 고치고 결과로 돌아오세요.',
  },
  {
    id: 'checklist',
    name: '남은 준비 확인',
    icon: 'check',
    parts: 'CheckRow · TaskProgress',
    note: '준비한 항목을 체크한 뒤 남은 일만 모아 보세요.',
  },
  {
    id: 'compare',
    name: '주택형 비교',
    icon: 'columns-2',
    parts: 'Disclosure · ComparisonTable',
    note: '과천 S12의 두 주택형을 같은 축척으로 비교하고 원하는 도면을 여세요.',
  },
  {
    id: 'details',
    name: '도면 정보 열기',
    icon: 'layers',
    parts: 'DialogPanel · FactList',
    note: '도면의 출처를 확인하고, 닫기나 Esc로 원래 자리로 돌아오세요.',
  },
];
export function isPatternHash(hash) {
  return PATTERNS.some((p) => 'pattern-' + p.id === hash);
}
const byHash = () => PATTERNS.find((p) => location.hash === '#pattern-' + p.id)?.id || 'measure';

const examples = [
  { title: '과천 S12', region: '경기 과천', hasPlan: true },
  { title: '서울 지역 예시', region: '서울', hasPlan: false },
  { title: '경기 남부 예시', region: '경기', hasPlan: false },
];
function SearchExample() {
  const [query, setQuery] = useState(''),
    [scope, setScope] = useState(false);
  const input = useRef(null),
    all = useRef(null);
  const matches = examples.filter(
    (n) => (n.title + ' ' + n.region).includes(query.trim()) && (!scope || n.hasPlan),
  );
  return (
    <>
      <NoticeSearch
        heading={<h4>공고 검색 예시</h4>}
        query={query}
        setQuery={setQuery}
        withPlanOnly={scope}
        setWithPlanOnly={setScope}
        searchInput={input}
        allNotices={all}
        count={matches.length}
      />
      {matches.length ? (
        <ul class="rg-example-list">
          {matches.map((n) => (
            <li key={n.title}>
              <strong>{n.title}</strong>
              <span>{n.hasPlan ? '도면 있음' : n.region}</span>
            </li>
          ))}
        </ul>
      ) : (
        <NoNoticeMatches
          query={query}
          withPlanOnly={scope}
          clearQuery={() => {
            setQuery('');
            input.current?.focus();
          }}
          clearScope={() => {
            setScope(false);
            all.current?.focus();
          }}
        />
      )}
    </>
  );
}
const steps = [
  { id: 0, title: '가구 선택' },
  { id: 1, title: '확인' },
  { id: 2, title: '완료' },
];
function StepExample() {
  const [step, setStep] = useState(0),
    [kind, setKind] = useState('침대');
  const heading = useRef(null),
    entered = useRef(false);
  useLayoutEffect(() => {
    if (entered.current) heading.current?.focus();
  }, [step]);
  function move(next) {
    entered.current = true;
    setStep(next);
  }
  return (
    <>
      <StepNav label="가구 준비 단계 예시" steps={steps} current={step} onSelect={move} />
      <h4 tabIndex={-1} ref={heading}>
        {['어떤 가구를 준비하나요?', kind + ' 선택을 확인하세요', kind + ' 선택을 마쳤어요'][step]}
      </h4>
      {step === 0 && (
        <fieldset class="rg-inline-choices" aria-label="예시 가구">
          {['침대', '책상'].map((name) => (
            <Choice
              key={name}
              name="rg-pattern-step"
              checked={kind === name}
              label={name}
              onChange={() => setKind(name)}
            />
          ))}
        </fieldset>
      )}
      <Action onClick={() => move(step === 2 ? 0 : step + 1)}>
        {['다음', '선택 완료', '다시 고르기'][step]}
      </Action>
    </>
  );
}
function ReviewExample() {
  const [category, setCategory] = useState(''),
    [editing, setEditing] = useState(false);
  const target = useRef(null),
    returnTo = useRef(null),
    moved = useRef(false),
    draft = useRef('');
  useLayoutEffect(() => {
    if (moved.current) (editing ? target.current : returnTo.current)?.focus();
  }, [editing]);
  function edit() {
    draft.current = category;
    moved.current = true;
    setEditing(true);
  }
  return (
    <>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setCategory(draft.current);
            setEditing(false);
          }}
        >
          <label>
            예시 신청 계층
            <select
              required
              ref={target}
              defaultValue={category}
              onChange={(e) => {
                draft.current = e.currentTarget.value;
              }}
            >
              <option value="">선택해 주세요</option>
              <option>대학생</option>
              <option>청년</option>
            </select>
          </label>
          <Action type="submit">수정한 답변 적용</Action>{' '}
          <Action variant="quiet" onClick={() => setEditing(false)}>
            취소
          </Action>
        </form>
      ) : (
        <>
          <h4 ref={returnTo} tabIndex={-1}>
            답변 확인 예시
          </h4>
          <ReviewList
            checks={[
              {
                label: '신청 계층',
                status: category ? 'met' : 'review',
                detail: category ? category + '을 선택했어요.' : '선택한 계층이 없어요.',
              },
              { label: '가구 종류', status: 'met', detail: '침대를 선택했어요.' },
            ]}
            canEdit={(label) => label === '신청 계층'}
            onEdit={edit}
          />
          {category && (
            <Action variant="quiet" onClick={edit}>
              계층 다시 고르기
            </Action>
          )}
        </>
      )}
    </>
  );
}
function ChecklistExample() {
  const [checked, setChecked] = useState({});
  return (
    <PreparationItems
      heading={<h4>공통 준비 항목</h4>}
      items={housingCommonPreparationItems()}
      checked={checked}
      onCheck={(id, value) => setChecked((prev) => ({ ...prev, [id]: value }))}
    />
  );
}
function DetailsExample() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <h4>
        {PLANS[0].complexName} · {PLANS[0].type}
      </h4>
      <Action
        variant="secondary"
        onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        도면 정보
      </Action>
      {open && <PlanInfoDialog plan={PLANS[0]} onClose={() => setOpen(false)} />}
    </>
  );
}

export function PatternLibrary({ children }) {
  const [selected, setSelected] = useState(byHash);
  useEffect(() => {
    const update = () => {
      if (isPatternHash(location.hash.slice(1)) || location.hash === '#patterns')
        setSelected(byHash());
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const demos = {
    search: <SearchExample />,
    steps: <StepExample />,
    review: <ReviewExample />,
    checklist: <ChecklistExample />,
    compare: <PlanComparison plans={PLANS} />,
    details: selected === 'details' ? <DetailsExample /> : null,
  };
  return (
    <section id="patterns" class="sg-main-section">
      <div class="sg-section-heading">
        <div>
          <h2>룸꾸 패턴</h2>
          <p>실제 화면에서 쓰는 일곱 가지 조작을 골라 보세요.</p>
        </div>
      </div>
      <nav class="rg-pattern-picker" aria-label="사용 패턴">
        {PATTERNS.map((p) => (
          <a
            key={p.id}
            id={'pattern-' + p.id}
            aria-controls={'demo-' + p.id}
            href={'#pattern-' + p.id}
            aria-current={selected === p.id ? 'true' : undefined}
            onClick={(e) => {
              if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                if (location.hash !== '#pattern-' + p.id)
                  history.pushState(null, '', '#pattern-' + p.id);
                setSelected(p.id);
              }
            }}
          >
            <Icon name={p.icon} size={18} />
            <span>{p.name}</span>
          </a>
        ))}
      </nav>
      {PATTERNS.map((p) => (
        <div
          key={p.id}
          id={'demo-' + p.id}
          hidden={selected !== p.id}
          class="rg-pattern-pane"
          role="region"
          aria-label={p.name}
        >
          {p.id === 'measure' ? (
            children
          ) : (
            <>
              <header>
                <h3>{p.id === 'compare' ? '과천 S12의 두 주택형' : p.name}</h3>
                <p>{p.note}</p>
                <code class="rg-part-names">{p.parts}</code>
              </header>
              <div class="rg-demo">{demos[p.id]}</div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
