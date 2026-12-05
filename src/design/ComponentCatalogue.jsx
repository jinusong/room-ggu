import { useState } from 'preact/hooks';
import { Action } from './components.jsx';
import {
  SearchField,
  ScopeBar,
  StepNav,
  CheckRow,
  TaskProgress,
  ReviewRow,
  ComparisonTable,
  Disclosure,
  DialogPanel,
  FactList,
} from './task-components.jsx';
import { Icon } from '../ui/icons.js';

function Example({ name, title, link, children }) {
  return (
    <article class="rg-mini">
      <header>
        <h4>{title}</h4>
        <code>{name}</code>
      </header>
      <div class="rg-mini-preview">{children}</div>
      <a href={'#pattern-' + link}>
        제품 패턴 보기 <Icon name="arrow-right" size={14} />
      </a>
    </article>
  );
}
const columns = [
  { key: 'width', label: '가로' },
  { key: 'depth', label: '깊이' },
];
const dimensions = [
  { label: '책상 예시', cell: (col) => (col.key === 'width' ? '120 cm' : '60 cm') },
];
export function ComponentCatalogue() {
  const [group, setGroup] = useState('find'),
    [query, setQuery] = useState(''),
    [scope, setScope] = useState(false),
    [step, setStep] = useState(0);
  const [check, setCheck] = useState(false),
    [edited, setEdited] = useState(false),
    [editing, setEditing] = useState(false),
    [show, setShow] = useState(false);
  return (
    <section class="rg-catalogue" aria-label="작업용 컴포넌트">
      <h3>작업용 컴포넌트</h3>
      <ScopeBar
        label="컴포넌트 분류"
        value={group}
        onChange={setGroup}
        options={[
          { value: 'find', label: '탐색과 이동' },
          { value: 'check', label: '확인과 진행' },
          { value: 'details', label: '비교와 상세' },
        ]}
      />
      <div class="rg-mini-grid">
        {group === 'find' ? (
          <>
            <Example name="SearchField" title="검색창" link="search">
              <SearchField label="예시 지역 찾기" value={query} onChange={setQuery} />
              <small role="status">
                {['서울', '경기', '인천']
                  .filter((region) => region.includes(query.trim()))
                  .join(' · ') || '일치하는 지역이 없어요.'}
              </small>
            </Example>
            <Example name="ScopeBar" title="목록 범위 선택" link="search">
              <ScopeBar
                label="도면 예시 범위"
                value={scope}
                onChange={setScope}
                options={[
                  { value: false, label: '전체' },
                  { value: true, label: '도면 있음' },
                ]}
              />
              <small role="status">{scope ? '과천 S12' : '과천 S12 · 서울 예시'}</small>
            </Example>
            <Example name="StepNav" title="단계 표시" link="steps">
              <StepNav
                label="부품 예시 단계"
                steps={[
                  { id: 0, title: '선택' },
                  { id: 1, title: '검토' },
                ]}
                current={step}
                onSelect={setStep}
              />
              <Action variant="secondary" onClick={() => setStep(step === 0 ? 1 : 0)}>
                {step === 0 ? '검토로 이동' : '선택으로 이동'}
              </Action>
            </Example>
          </>
        ) : group === 'check' ? (
          <>
            <Example name="CheckRow · TaskProgress" title="체크 행과 진행률" link="checklist">
              <CheckRow title="책상 치수 확인" checked={check} onChange={setCheck} />
              <TaskProgress label="부품 예시 진행률" count={Number(check)} total={1} />
            </Example>
            <Example name="ReviewRow" title="결과에서 수정하는 행" link="review">
              <ul class="rg-review-list">
                <ReviewRow
                  title="가구 메모"
                  tone={edited ? 'success' : 'warning'}
                  status={edited ? '확인 완료' : '추가 확인'}
                  detail={
                    edited ? '가구 종류를 책상으로 기록했어요.' : '가져갈 가구를 골라 주세요.'
                  }
                  actionLabel="가구 메모 수정"
                  onEdit={() => setEditing(true)}
                />
              </ul>
              {editing && (
                <Action
                  variant="secondary"
                  onClick={() => {
                    setEdited(true);
                    setEditing(false);
                  }}
                >
                  책상으로 기록
                </Action>
              )}
            </Example>
          </>
        ) : (
          <>
            <Example name="Disclosure · ComparisonTable" title="펼쳐 보는 비교표" link="compare">
              <Disclosure title="예시 가구 치수">
                <ComparisonTable label="책상 치수 예시" columns={columns} rows={dimensions} />
              </Disclosure>
            </Example>
            <Example name="DialogPanel · FactList" title="상세 창과 항목·값 목록" link="details">
              <Action
                variant="secondary"
                onClick={(e) => {
                  e.currentTarget.focus({ preventScroll: true });
                  setShow(true);
                }}
              >
                메모 상세 열기
              </Action>
              {show && (
                <DialogPanel title="가구 메모 예시" sheet onClose={() => setShow(false)}>
                  <div class="rg-mini-facts">
                    <FactList
                      facts={[
                        { label: '가구', value: '책상' },
                        { label: '가로', value: '120 cm' },
                        { label: '깊이', value: '60 cm' },
                      ]}
                    />
                  </div>
                </DialogPanel>
              )}
            </Example>
          </>
        )}
      </div>
    </section>
  );
}
