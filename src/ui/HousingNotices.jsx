import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { HOUSING_PLANS, NOTICE_LIST, studioLink } from '../app/housing-plans.js';
import { FURNITURE_FIT, HOUSING_DRAWINGS, ROOM_EDITOR } from '../app/navigation.js';
import { HOUSING_FEATURES } from '../app/housing-features.js';
import { HousingStudio } from './HousingStudio.jsx';
import { HousingHeader } from './HousingHeader.jsx';
import { HousingSavedPreparation } from './HousingSavedPreparation.jsx';
import { Action, Notice, StatusTag } from '../design/components.jsx';
import { PlanSketch } from './PlanSketch.jsx';
import { PlanComparison } from './PlanComparison.jsx';
import { NoticeSearch, NoNoticeMatches } from './NoticeSearch.jsx';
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
  const maxW = Math.max(...plans.map((p) => p.width));
  const maxD = Math.max(...plans.map((p) => p.depth));
  return (
    <article class="hn-ready">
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
              <PlanSketch plan={plan} maxW={maxW} maxD={maxD} />
              <span class="hn-type-title">
                <b>{plan.type}</b>
                <Icon name="arrow-right" size={16} />
              </span>
              <span>전용 {plan.area} m²</span>
            </a>
          ))}
        </div>
        <p class="rg-plan-note">점선은 가구를 놓을 수 있는 구역의 추정 범위예요.</p>
        <PlanComparison plans={plans} showSketches={false} />
      </div>
    </article>
  );
}
export function HousingNotices({ requested, initialPlansOnly, onOpenEditor }) {
  const directoryTitle = useRef(null);
  const searchInput = useRef(null);
  const allNotices = useRef(null);
  const [data, setData] = useState(null),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0),
    [query, setQuery] = useState(''),
    [withPlanOnly, setWithPlanOnly] = useState(initialPlansOnly);
  useLayoutEffect(() => {
    if (initialPlansOnly && !location.hash) {
      directoryTitle.current.focus({ preventScroll: true });
      directoryTitle.current.scrollIntoView({ block: 'start' });
    }
  }, []);
  function changeScope(plansOnly) {
    setWithPlanOnly(plansOnly);
    if (requested) return;
    const url = new URL(location.href);
    if (plansOnly) url.searchParams.set('scope', 'plans');
    else url.searchParams.delete('scope');
    history.replaceState(history.state, '', url);
  }
  useEffect(() => {
    if (requested) return;
    const restoreScope = () =>
      setWithPlanOnly(new URLSearchParams(location.search).get('scope') === 'plans');
    window.addEventListener('popstate', restoreScope);
    return () => window.removeEventListener('popstate', restoreScope);
  }, [requested]);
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
      return <HousingStudio initialPlan={chosen} plans={plans} onOpenEditor={onOpenEditor} />;
    }
  }
  const matches = (data?.notices || []).filter((n) =>
    (n.title + ' ' + n.region).includes(query.trim()),
  );
  const ready = matches.filter((n) => plansFor(n).length);
  const visible = withPlanOnly ? ready : matches;
  const DirectoryHeading = initialPlansOnly ? 'h1' : 'h2';
  return (
    <div class="hp-app hp-studio hg-guide hn-page">
      <HousingHeader current="notices" />
      <main class="hn-main">
        {!initialPlansOnly && !requested && <HousingSavedPreparation />}
        {!initialPlansOnly && (
          <section class="hn-hero" aria-labelledby="hn-title">
            <div class="hn-hero-copy">
              {/* 룸꾸의 주 과업 하나를 질문으로 둔다. 공고 탐색·자가진단·자유 편집기는 보조 경로다. */}
              <h1 id="hn-title">
                내 침대와 책상,
                <br />
                행복주택에 들어갈까?
              </h1>
              <p>
                치수를 한 번 적으면 과천 S12 공식 도면 16A·26A에 함께 놓아 보고 고른 집에서 3D로
                이어 꾸며요.
              </p>
              <div class="hn-hero-actions">
                <Action
                  variant="primary"
                  href={HOUSING_FEATURES.furnitureBridge ? FURNITURE_FIT : HOUSING_DRAWINGS}
                >
                  내 가구로 확인하기 <Icon name="arrow-right" size={17} />
                </Action>
                <Action variant="secondary" href={HOUSING_DRAWINGS}>
                  공고 도면 보기
                </Action>
                <Action variant="quiet" href={ROOM_EDITOR}>
                  내 방 꾸미기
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
        )}
        <section
          class="hn-directory"
          aria-labelledby="hn-directory-title"
          data-plans-entry={initialPlansOnly || undefined}
        >
          <NoticeSearch
            query={query}
            setQuery={setQuery}
            withPlanOnly={withPlanOnly}
            setWithPlanOnly={changeScope}
            count={data && visible.length}
            searchInput={searchInput}
            allNotices={allNotices}
            inputId="notice-search"
            heading={
              <DirectoryHeading id="hn-directory-title" ref={directoryTitle} tabIndex={-1}>
                행복주택 모집공고
              </DirectoryHeading>
            }
          />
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
                <NoNoticeMatches
                  query={query}
                  withPlanOnly={withPlanOnly}
                  clearQuery={() => {
                    setQuery('');
                    searchInput.current?.focus();
                  }}
                  clearScope={() => {
                    changeScope(false);
                    allNotices.current?.focus();
                  }}
                />
              )}
            </>
          )}
        </section>
        {initialPlansOnly && !requested && <HousingSavedPreparation />}
      </main>
    </div>
  );
}
