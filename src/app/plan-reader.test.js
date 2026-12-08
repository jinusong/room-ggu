import test from 'node:test';
import assert from 'node:assert/strict';
import { readPlanImage, planSpec, nameFor, labelRooms, phrases, readWidth } from './plan-reader.js';
import { buildStartPlan } from './ops.js';
import { spaces } from '../data.js';

// 흰 바탕에 검은 벽을 칠한 합성 평면도. 실제 공고 이미지는 저장소에 두지 않는다.
function drawPlan(W, H, walls) {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (const [x0, y0, x1, y1] of walls)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 20;
      }
  return { width: W, height: H, data };
}
// 바깥 500×700px(벽 14px), 가로벽 y=300(문 틈 x 120~200), 세로벽 x=280(위쪽 방 둘, 문 틈 y 150~210).
const T = 14;
const PLAN = drawPlan(600, 800, [
  [50, 50, 550, 50 + T],
  [50, 736, 550, 750],
  [50, 50, 50 + T, 750],
  [536, 50, 550, 750],
  [50, 300, 120, 300 + T],
  [200, 300, 550, 300 + T],
  [280, 50, 280 + T, 150],
  [280, 210, 280 + T, 300],
]);
const word = (text, x0, y0, x1, y1) => ({ text, bbox: { x0, y0, x1, y1 } });

test('검은 벽으로 나뉜 방 세 개와 벽 틈의 문을 찾는다', () => {
  const r = readPlanImage(PLAN);
  assert.ok(!r.error, r.error);
  assert.ok(Math.abs(r.wall - T) <= 3, `벽 두께 ${r.wall}`);
  assert.equal(r.rooms.length, 3);
  const big = r.rooms.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b));
  assert.ok(big.w > 440 && big.h > 380, '아래 큰 방');
  assert.ok(r.links.filter((l) => l.gap).length >= 2, '문 틈 두 개');
});

test('벽이 없는 사진은 고칠 방법과 함께 오류를 낸다', () => {
  const r = readPlanImage(drawPlan(300, 300, []));
  assert.match(r.error, /벽/);
});

test('읽은 이름을 가까운 방에 붙이고 없으면 가장 큰 방을 거실·침실로 짐작한다', () => {
  const r = readPlanImage(PLAN);
  const named = labelRooms(r.rooms, [word('욕실', 120, 160, 170, 180)]);
  assert.ok(named.some((x) => x.name === '욕실' && x.read));
  const guessed = labelRooms(r.rooms, []);
  assert.equal(guessed.filter((x) => x.name === '거실·침실').length, 1);
  assert.ok(guessed.every((x) => !x.read));
  assert.deepEqual(nameFor('거실/침실'), { name: '거실·침실', type: 'studio' });
  assert.deepEqual(nameFor('현 관'), { name: '현관', type: 'entry' });
  assert.equal(nameFor('4120'), null);
});

test('한 줄에 떨어져 있는 낱말은 나누고 붙은 글자는 합친다', () => {
  const out = phrases([
    {
      words: [
        word('거실', 10, 0, 40, 14),
        word('/침실', 42, 0, 80, 14),
        word('3620', 300, 0, 340, 14),
      ],
    },
  ]);
  assert.deepEqual(
    out.map((p) => p.text),
    ['거실/침실', '3620'],
  );
});

test('도면 밖 치수 가운데 세부 치수의 합과 맞는 전체 가로를 고른다', () => {
  const extent = { x0: 50, y0: 50, x1: 549, y1: 749 };
  const below = (text, x) => ({ text, bbox: { x0: x, y0: 770, x1: x + 30, y1: 784 } });
  const w = readWidth([below('2000', 100), below('3000', 350), below('5000', 250)], extent, T);
  assert.deepEqual(w, { mm: 5000, checked: true });
  // 안쪽 숫자(방 이름 옆 면적 등)와 벽 두께가 말이 안 되는 값은 쓰지 않는다.
  assert.equal(
    readWidth([{ text: '5000', bbox: { x0: 200, y0: 400, x1: 240, y1: 414 } }], extent, T),
    null,
  );
  assert.equal(readWidth([below('900', 200)], extent, T), null);
});

test('가로 치수로 cm 구조를 만들고 편집기 상태까지 이어진다', () => {
  const r = readPlanImage(PLAN);
  const labeled = labelRooms(r.rooms, []);
  const spec = planSpec(r, labeled, 500);
  assert.equal(spec.rooms.length, 3);
  const total = Math.max(...spec.rooms.map((x) => x.box.x + x.box.w));
  assert.ok(Math.abs(total - 500) <= 25, `전체 가로 ${total}cm`);
  assert.ok(spec.links.length >= 2);
  const { state } = buildStartPlan(spec, { source: '평면도 사진에서 읽은 크기' });
  assert.equal(spaces(state).length, 3);
  // 포함을 끈 방은 빠진다.
  const fewer = planSpec(
    r,
    labeled.map((x, i) => (i === 0 ? { ...x, keep: false } : x)),
    500,
  );
  assert.equal(fewer.rooms.length, 2);
});
