import { useEffect, useRef, useState } from 'preact/hooks';
import { HOUSING_PLANS, NOTICE_LIST, S12_NOTICE_ID, studioLink } from '../app/housing-plans.js';
import { HousingStudio } from './HousingStudio.jsx';
import { HousingHeader } from './HousingHeader.jsx';
import { HousingSavedPreparation } from './HousingSavedPreparation.jsx';
import { Action, FilterButton, Notice, StatusTag } from '../design/components.jsx';
import { Icon } from './icons.js';
import '../styles/housing.css';
import '../styles/housing-notices.css';

const shortDate = (s) => s.replaceAll('-', '.');
const checkedDate = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
function validNotice(n) {
  if (
    !n ||
    !['id', 'title', 'status', 'region', 'posted', 'url'].every(
      (key) => typeof n[key] === 'string' && n[key],
    ) ||
    (n.deadline !== null && typeof n.deadline !== 'string')
  )
    return false;
  const url = new URL(n.url);
  return (
    url.origin === 'https://apply.lh.or.kr' &&
    url.pathname === '/lhapply/apply/wt/wrtanc/selectWrtancInfo.do' &&
    url.searchParams.get('panId') === n.id
  );
}
function plansFor(notice) {
  return HOUSING_PLANS.filter(
    (p) =>
      p.sourceKind === 'official-drawing' &&
      p.noticeId === notice.id &&
      Array.isArray(notice.types) &&
      notice.types.includes(p.type),
  );
}
function NoticeMeta({ notice }) {
  return (
    <div class="hn-meta">
      <StatusTag tone={notice.status.includes('마감') ? 'neutral' : 'info'}>
        {notice.status}
      </StatusTag>
      <span>{notice.region}</span>
    </div>
  );
}
function ReadyNotice({ notice }) {
  const plans = plansFor(notice);
  const preview = notice.id === S12_NOTICE_ID && plans.some((p) => p.type === '16A');
  return (
    <article class={preview ? 'hn-ready' : 'hn-ready hn-text-only'}>
      {preview && (
        <div class="hn-plan-thumb">
          <img
            src="./s12-16a-plan.png"
            width="300"
            height="160"
            alt="과천 S12블록 16A 평면도 미리보기"
          />
        </div>
      )}
      <div class="hn-ready-body">
        <NoticeMeta notice={notice} />
        <h3>{notice.title}</h3>
        <div class="hn-ready-source">
          <span>공고일 {shortDate(notice.posted)}</span>
          <a href={notice.url} target="_blank" rel="noreferrer">
            LH 공고 원문 ↗
          </a>
        </div>
        <div class="hn-plan-links">
          {plans.map((plan) => (
            <a key={plan.id} href={studioLink(plan)} aria-label={plan.type + ' 가구 배치 시작'}>
              <b>{plan.type}</b>
              <span>{plan.area} m² 배치</span>
              <Icon name="arrow-right" size={15} />
            </a>
          ))}
        </div>
      </div>
    </article>
  );
}
export function HousingNotices({ requested }) {
  const searchInput = useRef(null);
  const allNotices = useRef(null);
  const [data, setData] = useState(null),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0),
    [query, setQuery] = useState(''),
    [withPlanOnly, setWithPlanOnly] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 12000);
    async function read() {
      try {
        const response = await fetch('./housing-notices.json', {
          cache: 'no-cache',
          signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const value = await response.json();
        if (
          !Number.isFinite(Date.parse(value.checkedAt)) ||
          !Array.isArray(value.notices) ||
          !value.notices.every(validNotice)
        )
          throw Error();
        if (active) setData(value);
      } catch {
        if (active) setFailed(true);
      } finally {
        clearTimeout(timeout);
      }
    }
    read();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);
  if (requested && data) {
    const notice = data.notices.find((n) => n.id === requested.notice);
    const plans = notice ? plansFor(notice) : [];
    const chosen = plans.find(
      (p) => p.type === requested.type && p.variant === (requested.variant || 'default'),
    );
    if (plans.length && (!requested.type || chosen)) {
      return <HousingStudio initialPlan={chosen} plans={plans} />;
    }
  }
  const matches = (data?.notices || []).filter((n) =>
    (n.title + ' ' + n.region).includes(query.trim()),
  );
  const ready = matches.filter((n) => plansFor(n).length);
  const visible = withPlanOnly ? ready : matches;
  return (
    <div class="hp-app hp-studio hg-guide hn-page">
      <HousingHeader current="notices" />
      <main class="hn-main">
        {!requested && <HousingSavedPreparation />}
        <section class="hn-hero" aria-labelledby="hn-title">
          <div class="hn-hero-copy">
            <h1 id="hn-title">
              행복주택
              <br />
              입주 준비
            </h1>
            <p>대학생·청년 기본 자격을 미리 확인해요.</p>
            <div class="hn-hero-actions">
              <Action variant="primary" href="?tool=housing">
                자가진단 시작 <Icon name="arrow-right" size={17} />
              </Action>
              <Action variant="quiet" href="#notice-search">
                공고 찾기 <Icon name="chevron-down" size={15} />
              </Action>
            </div>
          </div>
          <div class="hn-hero-art">
            <img
              src="./housing-room-model.webp"
              alt=""
              width="900"
              height="600"
              fetchpriority="high"
            />
          </div>
        </section>
        <section class="hn-directory" aria-labelledby="hn-directory-title">
          <div class="hn-directory-head">
            <h2 id="hn-directory-title">행복주택 모집공고</h2>
            <label class="hn-search">
              <Icon name="search" size={19} />
              <input
                id="notice-search"
                ref={searchInput}
                type="search"
                aria-label="공고명 또는 지역 검색"
                placeholder="공고명 또는 지역 검색"
                value={query}
                onInput={(e) => setQuery(e.currentTarget.value)}
              />
            </label>
          </div>
          <div class="hn-directory-options">
            <div class="hn-filters" role="group" aria-label="공고 목록 범위">
              <FilterButton
                type="button"
                ref={allNotices}
                selected={!withPlanOnly}
                onClick={() => setWithPlanOnly(false)}
              >
                전체 공고
              </FilterButton>
              <FilterButton
                type="button"
                selected={withPlanOnly}
                onClick={() => setWithPlanOnly(true)}
              >
                <Icon name="ruler" size={15} />
                도면 있는 공고
              </FilterButton>
            </div>
            {data && (
              <span class="hn-count" role="status">
                {visible.length}건
              </span>
            )}
          </div>
          <div class="hn-source">
            {data && <span>확인 {checkedDate.format(new Date(data.checkedAt))} (한국시간)</span>}
            <a href={NOTICE_LIST} target="_blank" rel="noreferrer">
              LH 공식 목록 ↗
            </a>
          </div>
          {requested && data && (
            <Notice tone="info" role="status" class="hn-note">
              이 주소의 배치 도면을 찾을 수 없어요. 아래에서 주택형을 골라 주세요.
            </Notice>
          )}
          {failed ? (
            <Notice
              class="hn-state"
              tone="danger"
              role="alert"
              title="공고 목록을 불러오지 못했어요."
              action={
                <Action
                  variant="secondary"
                  onClick={() => {
                    setFailed(false);
                    retry(attempt + 1);
                  }}
                >
                  다시 불러오기
                </Action>
              }
            />
          ) : !data ? (
            <Notice class="hn-state" tone="neutral" role="status">
              LH 공고 목록을 불러오는 중이에요.
            </Notice>
          ) : (
            <>
              {Date.now() - Date.parse(data.checkedAt) > 86400000 && (
                <p class="hn-help">확인한 지 하루가 지났어요. 접수 상태는 LH 원문을 확인하세요.</p>
              )}
              {visible.length > 0 ? (
                <ul class="hn-list">
                  {visible.map((n) => (
                    <li key={n.id}>
                      {plansFor(n).length ? (
                        <ReadyNotice notice={n} />
                      ) : (
                        <a class="hn-list-link" href={n.url} target="_blank" rel="noreferrer">
                          <div class="hn-entry">
                            <NoticeMeta notice={n} />
                            <strong>{n.title}</strong>
                          </div>
                          <div class="hn-dates">
                            <span>게시 {shortDate(n.posted)}</span>
                            {n.deadline && <span>마감 {shortDate(n.deadline)}</span>}
                          </div>
                          <span class="hn-out" aria-hidden="true">
                            ↗
                          </span>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <Notice class="hn-state" tone="neutral" role="status">
                  <p>
                    {query
                      ? '검색 결과가 없어요.'
                      : withPlanOnly
                        ? '도면 있는 공고가 없어요.'
                        : '표시할 공고가 없어요.'}
                  </p>
                  {query && (
                    <Action
                      variant="secondary"
                      onClick={() => {
                        setQuery('');
                        searchInput.current?.focus();
                      }}
                    >
                      검색어 지우기
                    </Action>
                  )}
                  {withPlanOnly && (
                    <Action
                      variant="quiet"
                      onClick={() => {
                        setWithPlanOnly(false);
                        allNotices.current?.focus();
                      }}
                    >
                      전체 공고 보기
                    </Action>
                  )}
                </Notice>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
