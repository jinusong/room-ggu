// 실제 상담 모델로 현관 추가·치수 변경·기준 공간 구분을 확인한다. 규칙 대체는 모델 성공으로 세지 않는다.
import { chromium } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
// 사용: npm run build && npx vite preview --port 4187 후 MODEL=large|light node eval/chat/size-phrases.mjs
// 모델 캐시가 있는 평가 프로필(.cache/download-model.mjs로 받음)의 origin을 그대로 쓴다.
const BASE = process.argv[2] || 'http://127.0.0.1:4187/?editor=free';
const PROFILE = path.resolve(process.env.PROFILE || '.cache/entry-model-light');
const MODEL = process.env.MODEL || 'light';
const ctx = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chrome',
  headless: true,
  viewport: { width: 1440, height: 900 },
  args: ['--enable-unsafe-webgpu'],
});
const page = ctx.pages()[0] || (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((choice) => {
  localStorage.setItem('room-ggu-model-choice', choice);
  localStorage.removeItem('room-ggu-model');
  localStorage.removeItem('room-ggu-v2');
  localStorage.removeItem('room-ggu-thread-v1');
}, MODEL);
await page.goto(BASE);
await page.waitForFunction(() => window.__roomggu?.ready(), null, { timeout: 60000 });
const t0 = Date.now();
for (;;) {
  const s = await page.evaluate(() => ({
    text: window.__roomggu.app.ai.text,
    model: window.__roomggu.app.ai.model,
    err: String(window.__roomggu.app.ai.error || ''),
    why: window.__roomggu.app.ai.why || null,
  }));
  if (s.text === 'ready') {
    console.log('READY', s.model, Math.round((Date.now() - t0) / 1000) + 's');
    break;
  }
  if (
    ['error', 'unsupported'].includes(s.text) ||
    (s.text === 'off' && Date.now() - t0 > 20000) ||
    Date.now() - t0 > 600000
  ) {
    console.log('MODEL NOT READY', JSON.stringify(s));
    fs.writeFileSync(
      'eval/chat/results/entrance-' + MODEL + '-1207.json',
      JSON.stringify(
        { at: new Date().toISOString(), model: MODEL, status: 'not-ready', state: s, errors },
        null,
        2,
      ),
    );
    await ctx.close();
    process.exit(2);
  }
  await page.waitForTimeout(2000);
}
const cases = [
  '현관 하나 추가해줘',
  '현관 가로 1.5m 세로 2m로 바꿔줘',
  '현관 옆에 화장실 추가해줘',
];
const results = [];
for (const text of cases) {
  await page.evaluate(() => window.__roomggu.store.cancelDraft?.());
  await page.locator('#chat-input').fill(text);
  await page.getByRole('button', { name: '설명 보내기', exact: true }).click();
  await page.waitForFunction(() => !window.__roomggu.app.busy, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const { app } = window.__roomggu;
    const turn = [...app.thread].reverse().find((t) => t.role === 'assistant');
    return {
      engine: turn.engine,
      fallback: turn.fallback || null,
      fixes: turn.fixes || [],
      reply: turn.text,
      draft: app.draft ? { type: app.draft.type, dims: app.draft.dims } : null,
      queue: (app.queue || []).map((q) => ({ type: q.type, dims: q.dims })),
      room: { type: app.state.room.type, w: app.state.room.w, d: app.state.room.d },
      entrances: app.state.floorplan.entrances || [],
    };
  });
  results.push({ text, ...r });
  console.log(JSON.stringify({ text, ...r }));
}
fs.writeFileSync(
  path.resolve('eval/chat/results/entrance-' + MODEL + '-1207.json'),
  JSON.stringify({ at: new Date().toISOString(), model: MODEL, results, errors }, null, 2),
);
console.log('errors', errors);
await ctx.close();
