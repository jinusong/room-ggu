import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S12_DEFAULT_PLANS as plans, COMPLEX, NOTICE, studioLink } from '../app/housing-plans.js';
import {
  NOTE_FURNITURE,
  readFurnitureNotes,
  writeFurnitureNotes,
} from '../app/housing-furniture-notes.js';
import {
  fitLink,
  readFitInputs,
  readFitLink,
  trialFurnitureFit,
  trialLayout,
} from '../app/housing-fit.js';
import { layoutHash } from '../app/housing-layout.js';
import { Action, Field, StatusTag } from '../design/components.jsx';
import { ScopeBar } from '../design/task-components.jsx';
import { PlanSketch } from './PlanSketch.jsx';
import { HousingHeader } from './HousingHeader.jsx';
import { Icon } from './icons.js';
import '../styles/housing.css';
import './FurnitureFitPage.css';

const axes = [
  ['width', '가로'],
  ['depth', '깊이'],
];
const maxW = Math.max(...plans.map((p) => p.width)),
  maxD = Math.max(...plans.map((p) => p.depth));
const names = Object.fromEntries(NOTE_FURNITURE.map((n) => [n.type, n.name]));

function Result({ plan, trial, notes }) {
  const [soloType, setSoloType] = useState('bed');
  const items = trial?.items || [];
  const all = trial && items.length === notes.length;
  const separately = trial && !all && trial.soloItems.length === notes.length;
  const shown = separately
    ? [trial.soloItems.find((i) => i.type === soloType) || trial.soloItems[0]]
    : items;
  const label = !trial
    ? '비교 전'
    : all
      ? notes.length === 1
        ? '자리 찾음'
        : '함께 놓은 예시'
      : separately
        ? '각각 놓을 자리만 찾음'
        : items.length
          ? '일부 가구 자리 찾음'
          : '자리를 못 찾음';
  return (
    <article class="fit-plan" aria-label={plan.type + ' 시험 배치'}>
      <header>
        <div>
          <h3>{plan.type}</h3>
          <span>전용 {plan.area} m²</span>
        </div>
        <StatusTag tone={!trial ? 'neutral' : all ? 'success' : 'warning'}>{label}</StatusTag>
      </header>
      <figure>
        <PlanSketch plan={plan} maxW={maxW} maxD={maxD} items={shown} />
        <figcaption>
          {trial
            ? items.length
              ? '그림에 놓인 가구 · ' + shown.map((i) => names[i.type]).join(' · ')
              : '놓은 가구 없음'
            : '점선 · 가구 배치 구역'}
        </figcaption>
      </figure>
      {trial && (
        <div class="fit-explanation">
          {separately && (
            <ScopeBar
              label={plan.type + ' 따로 놓아 보기'}
              options={trial.soloItems.map((i) => ({
                value: i.type,
                label: names[i.type] + '만 보기',
              }))}
              value={shown[0].type}
              onChange={setSoloType}
            />
          )}
          <ul>
            {notes.map((n) => {
              const placed = shown.find((i) => i.type === n.type);
              return (
                <li key={n.type}>
                  <strong>{names[n.type]}</strong>
                  <span>
                    {n.width} × {n.depth} cm
                  </span>
                  <small>
                    {placed
                      ? placed.angle === 90
                        ? '90° 돌려 놓음'
                        : '놓음'
                      : trial.soloItems.some((i) => i.type === n.type)
                        ? '따로 놓을 자리 있음'
                        : '자리 못 찾음'}
                  </small>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {/* 찾은 자리를 그대로 도면 편집기로 넘긴다. 편집기에 배치가 있으면 바꿀지 먼저 묻는다. */}
      <a
        href={studioLink(plan) + (shown.length ? layoutHash(trialLayout(plan, shown)) : '')}
        target="_blank"
        rel="noreferrer"
      >
        {(shown.length ? `이 배치로 ${plan.type} 도면 편집` : `${plan.type} 도면 편집 열기`) +
          ' (새 창)'}{' '}
        <span aria-hidden="true">↗</span>
      </a>
    </article>
  );
}

function comparePlans(notes) {
  return { notes, trials: plans.map((p) => trialFurnitureFit(p, notes)) };
}

function ShareFit({ notes, edit }) {
  const url = new URL(fitLink(notes), location.href).href;
  const [status, setStatus] = useState('');
  const field = useRef(null);
  useLayoutEffect(() => {
    if (status === 'manual') field.current.focus();
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      setStatus('manual');
      field.current?.focus();
    }
  }
  return (
    <div class="fit-share">
      <Action type="button" variant="secondary" onClick={edit}>
        치수 수정
      </Action>
      <Action type="button" variant="secondary" onClick={copy}>
        결과 링크 복사
      </Action>
      <span role="status">{status === 'copied' ? '결과 링크를 복사했어요.' : ''}</span>
      {status === 'manual' && (
        <label>
          이 주소를 복사하세요
          <input
            ref={field}
            type="url"
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            readOnly
          />
        </label>
      )}
    </div>
  );
}

export function FurnitureFitPage({ sharedHash = '' }) {
  const [shared] = useState(() => readFitLink(sharedHash));
  const [saved] = useState(readFurnitureNotes);
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(
      (shared?.notes ?? saved.notes).map((n) => [
        n.type,
        { width: String(n.width), depth: String(n.depth) },
      ]),
    ),
  );
  const [source, setSource] = useState(shared?.notes ? 'link' : saved.notes.length ? 'memo' : '');
  const [memoMessage, setMemoMessage] = useState('');
  const [errors, setErrors] = useState({}),
    [result, setResult] = useState(() => (shared?.notes ? comparePlans(shared.notes) : null)),
    [changed, setChanged] = useState(false);
  const form = useRef(null),
    heading = useRef(null);
  useLayoutEffect(() => {
    if (result) heading.current?.focus();
  }, [result]);
  function change(type, field, value) {
    const next = { ...draft, [type]: { ...draft[type], [field]: value } };
    setDraft(next);
    setMemoMessage('');
    setSource('');
    if (location.hash && shared)
      history.replaceState(history.state, '', location.pathname + location.search);
    if (result) setChanged(true);
    setResult(null);
    if (Object.keys(errors).length)
      setErrors((previous) => {
        const current = readFitInputs(next).errors;
        return Object.fromEntries(
          Object.keys(previous)
            .filter((id) => current[id])
            .map((id) => [id, current[id]]),
        );
      });
  }
  function compare(event) {
    event.preventDefault();
    const { notes, errors: invalid } = readFitInputs(draft);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      form.current.elements.namedItem(Object.keys(invalid)[0])?.focus();
      return;
    }
    setChanged(false);
    setResult(comparePlans(notes));
  }
  function saveComparedNotes() {
    const current = readFurnitureNotes();
    const keep = current.notes.filter((note) => !result.notes.some((n) => n.type === note.type));
    const saved = current.saved && writeFurnitureNotes([...keep, ...result.notes]);
    setMemoMessage(
      saved
        ? '치수 메모에 저장했어요. 도면에서 ‘가구 추가’를 열어 불러오세요.'
        : '치수를 저장하지 못했어요. 브라우저 저장 설정을 확인한 뒤 다시 시도하세요.',
    );
  }
  const matches = result
    ? plans.filter((_, i) => result.trials[i].items.length === result.notes.length)
    : [];
  const subject = result?.notes.length === 2 ? '두 가구를 함께 놓은 예시' : '이 가구를 놓은 예시';
  return (
    <div class="hp-app hg-guide fit-page">
      <HousingHeader current="fit" />
      <main>
        <header class="fit-intro">
          <p>{COMPLEX} · 16A / 26A</p>
          <h1>내 가구로 주택형 비교</h1>
          <p>침대와 책상을 같은 조건으로 놓아 보고, 두 집에 각각 어떤 자리가 나는지 확인하세요.</p>
        </header>
        <div class="fit-workspace">
          <form ref={form} onSubmit={compare} noValidate>
            <h2>가져갈 가구</h2>
            <p>비교할 가구만 입력하세요. 가로와 깊이는 cm로 적어 주세요.</p>
            {shared?.error && location.hash === sharedHash && !result && (
              <p role="status">{shared.error}</p>
            )}
            {source && (
              <p class="fit-source">
                <Icon name="ruler" size={16} />
                {source === 'link'
                  ? '공유 링크에 담긴 가구 치수예요.'
                  : '이 브라우저에 저장한 가구 치수를 불러왔어요.'}
              </p>
            )}
            {!saved.saved && (
              <p role="status">저장한 치수를 읽지 못했어요. 직접 입력해서 비교하세요.</p>
            )}
            {NOTE_FURNITURE.map(({ type, name }) => (
              <fieldset key={type}>
                <legend>{name}</legend>
                <div class="fit-fields">
                  {axes.map(([field, label]) => {
                    const key = type + '-' + field;
                    return (
                      <Field key={key} label={label + ' (cm)'} error={errors[key]}>
                        {({ id, describedBy, invalid }) => (
                          <input
                            type="text"
                            inputMode="decimal"
                            id={id}
                            name={key}
                            aria-label={name + ' ' + label + ' (cm)'}
                            aria-describedby={describedBy}
                            aria-invalid={invalid}
                            value={draft[type]?.[field] ?? ''}
                            onInput={(e) => change(type, field, e.currentTarget.value)}
                          />
                        )}
                      </Field>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <Action type="submit">
              두 주택형에 놓아 보기 <Icon name="arrow-right" size={16} />
            </Action>
            <small>
              비교는 빈 도면에서 해요. 편집기를 열면 이 브라우저에 저장한 배치가 나와요.
            </small>
            {result && (
              <div class="fit-save">
                <Action type="button" variant="secondary" onClick={saveComparedNotes}>
                  비교한 치수를 메모에 저장
                </Action>
                <p role="status">
                  {memoMessage || '저장하면 도면 편집기에서도 같은 치수를 불러올 수 있어요.'}
                </p>
              </div>
            )}
          </form>
          <section class="fit-results" aria-labelledby="fit-result-title">
            <h2 id="fit-result-title" ref={heading} tabIndex={-1}>
              {result ? '시험 배치 결과' : '두 주택형의 배치 구역'}
            </h2>
            {result && (
              <p>
                {COMPLEX} ·{' '}
                {result.notes
                  .map((n) => names[n.type] + ' ' + n.width + ' × ' + n.depth + 'cm')
                  .join(' · ')}
              </p>
            )}
            <p role="status" class="fit-verdict">
              {changed
                ? '치수가 바뀌었어요. 다시 놓아 보면 결과가 갱신돼요.'
                : result
                  ? matches.length
                    ? subject + '를 ' + matches.map((p) => p.type).join('와 ') + '에서 찾았어요.'
                    : '두 주택형 모두에서 ' + subject + '를 찾지 못했어요.'
                  : '두 도면은 같은 축척이에요. 치수를 입력하면 가구 위치가 표시돼요.'}
            </p>
            {result && (
              <ShareFit
                key={fitLink(result.notes)}
                notes={result.notes}
                edit={() =>
                  form.current.elements.namedItem(result.notes[0].type + '-width')?.focus()
                }
              />
            )}
            <div class="fit-plans">
              {plans.map((plan, i) => (
                <Result key={plan.id} plan={plan} trial={result?.trials[i]} notes={result?.notes} />
              ))}
            </div>
            <p class="fit-limit">
              도면에서 추정한 배치 구역 안에서 가구를 90°씩 돌려 봤어요. 통로 폭, 가구 문을 여는
              공간, 배송·반입 경로는 현장에서 확인하세요.{' '}
              <a href={NOTICE} target="_blank" rel="noreferrer">
                LH 공고와 원본 도면 (새 창)
              </a>
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
