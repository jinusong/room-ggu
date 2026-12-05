import { SearchField, ScopeBar } from '../design/task-components.jsx';
import { Action, Notice } from '../design/components.jsx';

export function NoticeSearch({
  query,
  setQuery,
  withPlanOnly,
  setWithPlanOnly,
  count,
  searchInput,
  allNotices,
  heading,
  inputId,
}) {
  return (
    <>
      <div class="hn-directory-head">
        {heading}
        <SearchField
          id={inputId}
          label="공고명 또는 지역 검색"
          value={query}
          onChange={setQuery}
          inputRef={searchInput}
        />
      </div>
      <div class="hn-directory-options">
        <ScopeBar
          label="공고 목록 범위"
          value={withPlanOnly}
          onChange={setWithPlanOnly}
          options={[
            { value: false, label: '전체 공고', ref: allNotices },
            { value: true, label: '도면 있는 공고', icon: 'ruler' },
          ]}
        />
        {count != null && (
          <span class="hn-count" role="status">
            {count}건
          </span>
        )}
      </div>
    </>
  );
}

export function NoNoticeMatches({ query, withPlanOnly, clearQuery, clearScope }) {
  return (
    <Notice class="hn-state" tone="neutral" role="status">
      <p>
        {query
          ? '검색 결과가 없어요.'
          : withPlanOnly
            ? '도면 있는 공고가 없어요.'
            : '표시할 공고가 없어요.'}
      </p>
      {query && (
        <Action variant="secondary" onClick={clearQuery}>
          검색어 지우기
        </Action>
      )}
      {withPlanOnly && (
        <Action variant="quiet" onClick={clearScope}>
          전체 공고 보기
        </Action>
      )}
    </Notice>
  );
}
