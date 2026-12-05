import { useEffect, useState } from 'preact/hooks';
import { HOUSING_PLANS, NOTICE_LIST, S12_NOTICE_ID, studioLink } from '../app/housing-plans.js';
import { HousingStudio } from './HousingStudio.jsx';
import { HousingHeader } from './HousingHeader.jsx';
import { HousingSavedPreparation } from './HousingSavedPreparation.jsx';
import { Icon } from './icons.js';
import '../styles/housing.css';
import '../styles/housing-notices.css';

const shortDate = (s) => s.replaceAll('-', '.');
const checkedDate = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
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
      <span class="hn-status">{notice.status}</span>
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
              <span>{plan.area} m²</span>
              <Icon name="arrow-right" size={15} />
            </a>
          ))}
        </div>
      </div>
    </article>
  );
}
export function HousingNotices({ requested }) {
  const [data, setData] = useState(null),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0),
    [query, setQuery] = useState('');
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
  const ready = matches.filter((n) => plansFor(n).length),
    others = matches.filter((n) => !plansFor(n).length);
  return (
    <div class="hp-app hp-studio hn-page">
      <HousingHeader />
      <main class="hn-main">
        <div class="hn-heading">
          <div>
            <h1>행복주택 모집공고</h1>
            <p>입주할 공고를 찾고, 주택형을 골라 내 가구를 놓아 보세요.</p>
          </div>
          <label class="hn-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              aria-label="공고명 또는 지역 검색"
              placeholder="공고명 또는 지역 검색"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
          </label>
        </div>
        <div class="hn-source">
          {data && (
            <span>목록 확인 · {checkedDate.format(new Date(data.checkedAt))} (한국시간)</span>
          )}
          <a href={NOTICE_LIST} target="_blank" rel="noreferrer">
            LH 공식 목록 ↗
          </a>
        </div>
        {!requested && <HousingSavedPreparation />}
        {requested && data && (
          <p role="status" class="hn-note">
            이 주소의 배치 도면을 찾을 수 없어요. 아래에서 주택형을 골라 주세요.
          </p>
        )}
        {failed ? (
          <div class="hn-state" role="alert">
            <p>공고 목록을 불러오지 못했어요.</p>
            <button
              onClick={() => {
                setFailed(false);
                retry(attempt + 1);
              }}
            >
              다시 불러오기
            </button>
          </div>
        ) : !data ? (
          <p class="hn-state" role="status">
            LH 공고 목록을 불러오는 중이에요.
          </p>
        ) : (
          <>
            {Date.now() - Date.parse(data.checkedAt) > 86400000 && (
              <p class="hn-help">
                목록 확인 후 하루가 지났어요. 현재 접수 상태는 LH 원문에서 확인하세요.
              </p>
            )}
            {ready.length > 0 && (
              <section class="hn-section">
                <h2>가구 배치 가능한 공고</h2>
                {ready.map((n) => (
                  <ReadyNotice notice={n} key={n.id} />
                ))}
              </section>
            )}
            {others.length > 0 && (
              <section class="hn-section">
                <h2>
                  LH 공고 원문 <small>{others.length}건</small>
                </h2>
                <p class="hn-help">
                  아래 공고는 아직 배치 도면이 없어요. 공고명을 누르면 LH 원문이 열려요.
                </p>
                <ul class="hn-list">
                  {others.map((n) => (
                    <li key={n.id}>
                      <a href={n.url} target="_blank" rel="noreferrer">
                        <div>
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
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!matches.length && (
              <div class="hn-state" role="status">
                <p>{query ? '검색 결과가 없어요.' : '표시할 공고가 없어요.'}</p>
                {query && <button onClick={() => setQuery('')}>검색어 지우기</button>}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
