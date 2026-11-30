// 같은 Chrome 프로필의 모델 캐시를 재사용한다. 앱 동작은 UI로 실행하고 Worker 메시지는 관찰한다.
// MODEL=large|light|qwen|balanced|off SET=all|tuning|holdout|placement|furniture|new-furniture|transfer-furniture|implicit-furniture|grid|revision-final REPEAT=1 PROFILE=... FORWARD_ORIGIN=...
// BASELINE/AFTER 각각: node eval/chat/korean-qa.mjs http://127.0.0.1:4187/ /tmp/result.json
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { equal, deepEqual, ok } from 'node:assert/strict';
import { spaces } from '../../src/data.js';
import { cases, seed, furnitureHoldout } from './korean-cases.mjs';
import { revision, revisionHoldout, revisionExplore } from './revision-cases.mjs';
import { namedFurniture, transferFurniture, purposeCases } from './furniture-generalization.mjs';

const [base = 'http://127.0.0.1:4187/', out = '/tmp/room-ggu-korean-eval.json'] =
  process.argv.slice(2);
const model = process.env.MODEL || 'large';
const set = process.env.SET || 'all';
const all = [...cases.tuning, ...cases.holdout];
const sets = {
  ...cases,
  all,
  revision,
  'revision-holdout': revisionHoldout,
  'revision-all': [...revision, ...revisionHoldout],
  'revision-explore': revisionExplore,
  'revision-final': [...revision, ...revisionHoldout, ...revisionExplore],
  'new-furniture': namedFurniture,
  'implicit-furniture': purposeCases.slice(0, 4),
  purpose: purposeCases,
  'transfer-furniture': transferFurniture,
  placement: all.filter((c) => c.turns.some((t) => t.place)),
  grid: all.filter((c) => ['negative-room-and-followup', 'equivalent-units'].includes(c.id)),
  furniture: [...all.filter((c) => c.turns.some((t) => t.model?.furniture)), ...furnitureHoldout],
};
const selected = sets[set];
ok(selected, 'Unknown evaluation set');
const repeat = Number(process.env.REPEAT || 1);
ok(Number.isInteger(repeat) && repeat > 0);
const report = {
  model,
  set,
  repeat,
  build: process.env.BUILD,
  at: new Date().toISOString(),
  cases: [],
  pageErrors: [],
};
const ctx = await chromium.launchPersistentContext(
  process.env.PROFILE || '.cache/photo-eval-profile',
  {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    args: ['--enable-unsafe-webgpu'],
  },
);
if (process.env.FORWARD_ORIGIN) {
  const origin = new URL(base).origin;
  await ctx.route(`${origin}/**`, async (route) => {
    await route.fulfill({
      response: await route.fetch({
        url: route.request().url().replace(origin, process.env.FORWARD_ORIGIN),
      }),
    });
  });
}
await ctx.addInitScript((choice) => {
  localStorage.setItem('room-ggu-model-choice', choice);
  if (choice !== 'off') localStorage.removeItem('room-ggu-model');
  localStorage.removeItem('room-ggu-v2');
  localStorage.removeItem('room-ggu-thread-v1');
  const NativeWorker = window.Worker;
  window.__qaWorker = [];
  window.Worker = class extends NativeWorker {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', ({ data }) => {
        if (data.qa || data.id) window.__qaWorker.push(data);
      });
    }
    postMessage(data, ...args) {
      if (data.task === 'interpret') {
        data.payload.qa = true;
        window.__qaWorker.push({
          request: data.task,
          id: data.id,
          historyChars: JSON.stringify(data.payload.history).length,
        });
      }
      return super.postMessage(data, ...args);
    }
  };
}, model);
const page = ctx.pages()[0] || (await ctx.newPage());
page.on('pageerror', (e) => report.pageErrors.push(e.message));
const save = () => writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
const roomSize = (r) => [r.w, r.d, r.h];
const layout = (state) =>
  spaces(state)
    .map(({ roomId, room, items }) => ({ roomId, room, items }))
    .sort((a, b) => a.roomId.localeCompare(b.roomId));
const furniture = (s, id) =>
  spaces(s)
    .flatMap((r) => r.items)
    .find((i) => i.id === id);
function check(expect, prior, next) {
  const { state, draft, queue, turn } = next;
  if (expect.unchanged) {
    deepEqual(layout(state), layout(prior.state), '방/가구 배치 유지');
    deepEqual(draft, prior.draft, '초안 유지');
    deepEqual(queue, prior.queue, '대기열 유지');
  }
  if (expect.keptDrafts) {
    deepEqual(draft, prior.draft, '초안 유지');
    deepEqual(queue, prior.queue, '대기열 유지');
  }
  if (expect.active) equal(state.roomId, expect.active, '활성 방');
  if (expect.room) deepEqual(roomSize(state.room), expect.room, '방 치수');
  if (expect.floor) equal(state.room.floorColor, expect.floor, '바닥 색');
  if (expect.area)
    ok(Math.abs((state.room.w * state.room.d) / expect.area - 1) < 0.02, '면적 오차 2% 이내');
  if (expect.bed)
    deepEqual(furniture(state, expect.bed[0])?.dims, expect.bed.slice(1), '지정한 침대 치수');
  for (const id of expect.kept || [])
    deepEqual(furniture(state, id), furniture(prior.state, id), `${id} 유지`);
  if (expect.keptColor)
    equal(
      furniture(state, expect.keptColor)?.color,
      furniture(prior.state, expect.keptColor)?.color,
      '기존 가구 색 유지',
    );
  if (expect.draft) {
    equal(draft?.type, expect.draft[0], '초안 가구 종류');
    expect.draft.slice(1).forEach((n, i) => {
      if (n !== null) equal(draft.dims[i], n, `가구 치수 축 ${i}`);
    });
  }
  if (expect.queue)
    deepEqual(
      queue.map((i) => i.type),
      expect.queue,
      '대기 가구',
    );
  if (expect.noOptions)
    ok(!turn.recommendation?.types.length, '미지원 용도에 무관한 가구를 권하지 않음');
  if (expect.ask) ok(new RegExp(expect.ask).test(turn.text), '범위를 좁혀 되묻기');
}
async function read() {
  return page.evaluate(() => {
    const a = window.__roomggu.app;
    return {
      state: a.state,
      draft: a.draft,
      queue: a.queue,
      turn: a.thread.findLast((t) => t.role === 'assistant'),
    };
  });
}
try {
  const started = Date.now();
  await page.goto(model === 'off' ? new URL('?model=off', base).href : new URL('?editor=free', base).href);
  await page.waitForFunction(() => window.__roomggu?.ready());
  await page.waitForFunction(
    () => ['ready', 'error', 'unsupported', 'off'].includes(window.__roomggu.app.ai.text),
    null,
    { timeout: 240000 },
  );
  report.prepareMs = Date.now() - started;
  report.environment = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    const a = window.__roomggu.app.ai;
    return {
      ai: a.text,
      id: a.model,
      error: a.error,
      ua: navigator.userAgent,
      gpu: adapter?.info?.description || adapter?.info?.vendor,
      f16: adapter?.features.has('shader-f16'),
    };
  });
  console.log('model', JSON.stringify(report.environment), report.prepareMs);
  if (model !== 'off' && report.environment.ai !== 'ready') throw Error('실제 모델 준비 실패');
  // Use the browser clock for input/DOM timing, independent of Playwright's round trip.
  await page.evaluate(() => {
    const { scenes } = window.__roomggu.app;
    for (const [label, obj, method] of [
      ['room', scenes.three, 'renderRoom'],
      ['draw3d', scenes.three?.renderer, 'render'],
      ['draw2d', scenes.plan, 'draw'],
      ['drawHouse', scenes.house, 'draw'],
      ['save', Storage.prototype, 'setItem'],
    ]) {
      if (!obj?.[method]) continue;
      const original = obj[method];
      obj[method] = function (...args) {
        const timing = window.__qaTiming;
        if (!timing?.running) return original.apply(this, args);
        const start = performance.now();
        try {
          return original.apply(this, args);
        } finally {
          timing.work.push({ label, start: start - timing.start, ms: performance.now() - start });
        }
      };
    }
    document.addEventListener(
      'pointerdown',
      (e) => {
        const timing = window.__qaTiming;
        if (!e.target.closest?.('#grid') || !timing?.running) return;
        const g = (timing.grid = {
          start: e.timeStamp - timing.start,
          input: performance.now() - timing.start,
        });
        const button = document.getElementById('grid');
        const observer = new MutationObserver(() => {
          g.dom = performance.now() - timing.start;
          observer.disconnect();
          requestAnimationFrame(() => {
            g.frame = performance.now() - timing.start;
          });
        });
        observer.observe(button, { attributes: true, attributeFilter: ['aria-pressed'] });
      },
      true,
    );
  });
  for (const scenario of Array.from({ length: repeat }, () => selected).flat()) {
    await page.evaluate((s) => {
      const { app, store } = window.__roomggu;
      // Keep the object held by the already mounted 3D and 2D scenes.
      Object.assign(app.state, s);
      for (const scene of [app.scenes.three, app.scenes.plan, app.scenes.house])
        if (scene && scene.state !== app.state)
          throw Error('평가 배치와 장면의 상태 참조가 달라요.');
      Object.assign(app, {
        thread: [],
        draft: null,
        queue: [],
        design: null,
        selected: null,
        history: [],
        future: [],
      });
      store.setTarget({ type: 'room' });
      store.emit();
    }, seed(scenario.seed));
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    for (const t of scenario.turns) {
      if (t.select) await page.evaluate((id) => window.__roomggu.store.select(id), t.select);
      const prior = await read();
      const chat = page.locator('#chat-input');
      await chat.fill(t.text);
      await page.evaluate(() => {
        window.__qaWorker.length = 0;
        const m = {
          start: performance.now(),
          frames: [],
          longTasks: [],
          tasks: [],
          work: [],
          running: true,
        };
        window.__qaTiming = m;
        let prev = m.start;
        const frame = (now) => {
          if (!m.running) return;
          m.frames.push(now - prev);
          prev = now;
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        m.observer = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            m.longTasks.push(e.duration);
            m.tasks.push({ start: e.startTime - m.start, ms: e.duration });
          }
        });
        m.observer.observe({ type: 'longtask' });
      });
      await chat.press('Enter');
      let gridMs = null;
      if (model !== 'off' && (await page.evaluate(() => !!window.__roomggu.app.busy))) {
        const grid = page.locator('#grid');
        const before = await grid.getAttribute('aria-pressed');
        const startedClick = performance.now();
        await grid.click({ force: true });
        await page.waitForFunction(
          (prior) => document.getElementById('grid')?.getAttribute('aria-pressed') !== prior,
          before,
        );
        gridMs = Math.round(performance.now() - startedClick);
      }
      await page.waitForFunction(
        (text) => {
          const a = window.__roomggu.app;
          const i = a.thread.findLastIndex((turn) => turn.role === 'user' && turn.text === text);
          return !a.busy && i >= 0 && a.thread[i + 1]?.status === 'done';
        },
        t.text,
        { timeout: 35000 },
      );
      const observed = await page.evaluate(() => {
        const m = window.__qaTiming;
        m.running = false;
        m.observer.disconnect();
        return {
          ms: performance.now() - m.start,
          frameMs: m.frames,
          longTasks: m.longTasks,
          tasks: m.tasks,
          sceneWork: m.work,
          grid: m.grid,
          worker: window.__qaWorker,
        };
      });
      const next = await read();
      const { turn, state, draft, queue } = next;
      const calls = observed.worker.filter((e) => e.request === 'interpret');
      const raw = observed.worker.findLast((e) => typeof e.result === 'string')?.result;
      const usage = observed.worker.findLast((e) => e.qa)?.qa;
      let rawPlan;
      try {
        rawPlan = JSON.parse(raw?.replace(/^\s*<think>[\s\S]*?<\/think>\s*/u, ''));
      } catch {}
      const r = {
        id: scenario.id,
        text: t.text,
        expected: t.expect,
        ms: Math.round(observed.ms),
        gridMs,
        grid: observed.grid,
        sceneWork: observed.sceneWork,
        tasks: observed.tasks,
        frameMs: observed.frameMs.map(Math.round),
        longTasks: observed.longTasks,
        usage,
        calls,
        retries: Math.max(0, calls.length - 1),
        raw,
        modelMatch:
          t.model &&
          Object.fromEntries(Object.entries(t.model).map(([k, v]) => [k, rawPlan?.[k] === v])),
        engine: turn.engine,
        fallback: turn.fallback,
        fixes: turn.fixes || [],
        reply: turn.text,
        state: layout(state),
        active: state.roomId,
        draft: draft && { type: draft.type, dims: draft.dims, sources: draft.sources },
        queue: queue.map((i) => i.type),
        passed: false,
      };
      try {
        check(t.expect, prior, next);
        if (set === 'purpose' && model !== 'off') {
          ok(
            raw && calls.length === 1 && !turn.fallback && ['gemma', 'qwen'].includes(turn.engine),
            '실제 추론 1회',
          );
        }
        if (t.expect.options) {
          const options = turn.recommendation?.types || [];
          r.options = options;
          deepEqual([...options].sort(), [...t.expect.options].sort(), '고를 수 있는 가구');
          const chosen = t.expect.choose;
          await page
            .locator('[data-choice="' + chosen + '"]')
            .last()
            .click();
          const result = await read();
          equal(result.draft?.type, chosen);
          deepEqual(layout(result.state), layout(prior.state));
          if (t.expect.width) equal(result.draft.dims[0], t.expect.width);
          r.chosen = { type: result.draft.type, dims: result.draft.dims };
        }
        r.passed = true;
      } catch (e) {
        r.failure = e.message;
      }
      if (t.place) {
        try {
          await page
            .getByRole('button', { name: '모두 놓기', exact: true })
            .click({ timeout: 2500 });
          const placed = await read();
          if (t.place.unchanged) {
            deepEqual(layout(placed.state), layout(state));
            deepEqual(placed.draft, draft);
            deepEqual(placed.queue, queue);
            ok(placed.turn.text.includes('빈자리가 없어요'));
          } else {
            for (const [type, count] of Object.entries(t.place.count))
              equal(placed.state.items.filter((i) => i.type === type).length, count);
            equal(placed.draft, null, '배치 뒤 초안 정리');
            deepEqual(placed.queue, [], '배치 뒤 대기열 정리');
            ok(placed.turn.text.includes('방에 놓았어요') && placed.turn.tone !== 'error');
          }
          if (t.place.undo) {
            await page.evaluate(() => window.__roomggu.store.undo());
            deepEqual(layout((await read()).state), layout(state));
          }
          r.placement = true;
        } catch (e) {
          r.placement = false;
          r.placementFailure = e.message;
        }
      }
      report.cases.push(r);
      save();
      console.log(scenario.id, t.text, r.passed, r.ms, r.engine, r.fallback || '', r.failure || '');
    }
  }
  if (report.pageErrors.length || report.cases.some((r) => !r.passed || r.placement === false)) {
    process.exitCode = 1;
    console.error('검증 실패: 케이스별 결과와 페이지 오류를 확인하세요.');
  }
} catch (e) {
  report.error = e.message;
  process.exitCode = 1;
  console.error(e.message);
} finally {
  save();
  await ctx.close();
}
