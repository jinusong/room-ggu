import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readPlanImage,
  planSpec,
  nameFor,
  labelRooms,
  phrases,
  readWidth,
  estimateWidth,
  cleanForText,
  mergeLines,
  narrowParts,
} from './plan-reader.js';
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
  // 흑백으로 읽을 때 실제로 나온 오인식도 방 이름으로 받는다.
  assert.equal(nameFor('심실').name, '침실');
  assert.equal(nameFor('낭코나').name, '발코니');
  assert.equal(nameFor('실믹기실').name, '실외기실');
  assert.equal(nameFor('주발').name, '주방');
  // 이름 뒤에 다른 글자가 붙어 상자가 옆 방까지 늘어나도 이름 부분이 있는 방에 붙인다.
  const left = r.rooms.find((x) => x.y < 200 && x.x < 200),
    right = r.rooms.find((x) => x.y < 200 && x.x > 200);
  const glued = labelRooms(r.rooms, [
    word('침실sssaid', left.x + left.w - 60, 100, right.x + right.w / 2 + 40, 116),
  ]);
  assert.equal(glued[r.rooms.indexOf(left)].name, '침실');
  assert.equal(glued[r.rooms.indexOf(right)].read, false);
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

test('도면 테두리·표제란 선은 집의 범위에서 빼고 방에 닿은 벽으로 가로를 잰다', () => {
  // 800×900 종이: 맨 위 테두리선, 아래 표제란 두 줄. 집은 x 100~600.
  const walls = [
    [100, 50, 600, 50 + T],
    [100, 736, 600, 750],
    [100, 50, 100 + T, 750],
    [586, 50, 600, 750],
    [100, 300, 170, 300 + T],
    [250, 300, 600, 300 + T],
    [0, 4, 800, 4 + T],
    [0, 800, 800, 800 + T],
    [0, 860, 800, 860 + T],
  ];
  const r = readPlanImage(drawPlan(800, 900, walls));
  assert.ok(!r.error, r.error);
  assert.ok(
    Math.abs(r.extent.x0 - 100) <= 3 && Math.abs(r.extent.x1 - 599) <= 3,
    JSON.stringify(r.extent),
  );
  assert.ok(r.extent.y1 < 760, `표제란을 뺀 아래 끝 ${r.extent.y1}`);
});

test('치수가 없으면 이름을 읽은 방의 흔한 넓이로 전체 가로를 어림한다', () => {
  const r = readPlanImage(PLAN);
  const pxW = r.extent.x1 - r.extent.x0 + 1 - r.wall;
  const top = r.rooms.find((x) => x.y < 200 && x.x < 200);
  // 욕실만 읽었으면 욕실 2.5㎡로 축척을 낸다.
  const named = labelRooms(r.rooms, [word('욕실', top.x + 20, top.y + 20, top.x + 60, top.y + 36)]);
  const bath = named.find((x) => x.read);
  const e = estimateWidth(r, named);
  const expected = pxW * Math.sqrt(2.5e4 / r.areas[bath.region]);
  assert.ok(Math.abs(e.cm - expected) <= 10, `${e.cm} vs ${expected}`);
  assert.deepEqual(e.basis, ['욕실']);
  assert.equal(e.rough, false);
  // 같은 도면을 절반 크기로 그려도 어림한 가로는 거의 같다(사진 해상도와 무관).
  const half = readPlanImage(
    drawPlan(
      300,
      400,
      [
        [50, 50, 550, 64],
        [50, 736, 550, 750],
        [50, 50, 64, 750],
        [536, 50, 550, 750],
        [50, 300, 120, 314],
        [200, 300, 550, 314],
        [280, 50, 294, 150],
        [280, 210, 294, 300],
      ].map((w) => w.map((v) => v / 2)),
    ),
  );
  const halfTop = half.rooms.find((x) => x.y < 100 && x.x < 100);
  const halfE = estimateWidth(
    half,
    labelRooms(half.rooms, [
      word('욕실', halfTop.x + 10, halfTop.y + 10, halfTop.x + 30, halfTop.y + 18),
    ]),
  );
  assert.ok(Math.abs(halfE.cm - e.cm) <= e.cm * 0.08, `${halfE.cm} vs ${e.cm}`);
  // 이름을 하나도 못 읽으면 가장 큰 공간을 14㎡로 보고 거칠게 어림했다고 알린다.
  const rough = estimateWidth(r, labelRooms(r.rooms, []));
  assert.equal(rough.rough, true);
  assert.deepEqual(rough.basis, []);
  // 큰 방을 욕실(2.5㎡)로 읽으면 집 전체가 14㎡보다 작아진다. 최저주거기준 14㎡에 맞추고 알린다.
  const bottom = r.rooms.reduce((m, x) => (x.w * x.h > m.w * m.h ? x : m));
  const tiny = estimateWidth(
    r,
    r.rooms.map((x) => ({ ...x, name: x === bottom ? '욕실' : '공간', read: x === bottom })),
  );
  const inside = Object.values(r.areas).reduce((n, v) => n + v, 0);
  assert.equal(tiny.floor, true);
  assert.ok(Math.abs(tiny.cm - pxW * Math.sqrt(14e4 / inside)) <= 10, `${tiny.cm}`);
  assert.equal(e.floor, false);
  // 따로 떨어진 침실이 있는 집의 거실·침실은 거실(거실·주방 합친 넓이)로 본다.
  const two = estimateWidth(
    r,
    r.rooms.map((x, i) => ({ ...x, name: i === 0 ? '침실' : '거실·침실', read: true })),
  );
  assert.ok(two.basis.includes('거실') && !two.basis.includes('거실·침실'));
});

test('글자 인식용 흑백 사진은 어두운 글자만 검게 남기고 같은 자리에서 두 번 읽은 글자는 하나로 합친다', () => {
  const img = {
    width: 3,
    height: 1,
    data: new Uint8ClampedArray([30, 30, 30, 255, 100, 100, 100, 255, 200, 180, 160, 255]),
  };
  const bw = cleanForText(img);
  assert.deepEqual([...bw.data.filter((_, i) => i % 4 === 0)], [0, 0, 255]);
  const a = [word('거실', 10, 10, 40, 24), word('3620', 100, 300, 140, 314)];
  const b = [word('거실', 12, 11, 41, 25), word('주방', 200, 10, 230, 24)];
  assert.deepEqual(
    mergeLines(a, b).map((x) => x.text),
    ['거실', '3620', '주방'],
  );
});

test('50cm보다 좁은 조각은 벽 없이 이어진 옆 공간에 합치고 1m보다 좁은 드레스룸은 그대로 넣는다', () => {
  // 1px = 1cm. 위쪽 조리대 띠(40cm)는 아래 주방과 같은 바닥 덩어리, 오른쪽 드레스룸은 90cm.
  const rooms = [
    { x: 0, y: 40, w: 200, h: 260, name: '주방', type: 'kitchen', read: true, struct: 1 },
    { x: 0, y: 0, w: 300, h: 40, name: '공간', type: 'studio', read: false, struct: 1 },
    { x: 200, y: 40, w: 90, h: 150, name: '드레스룸', type: 'studio', read: true, struct: 2 },
    { x: 200, y: 190, w: 100, h: 30, name: '공간', type: 'studio', read: false, struct: 3 },
  ];
  const result = {
    extent: { x0: 0, y0: 0, x1: 299, y1: 299 },
    wall: 0,
    links: [
      { a: 0, b: 1, same: true, edge: { vertical: false, at: 40, s: 0, e: 200 } },
      {
        a: 0,
        b: 2,
        same: false,
        edge: { vertical: true, at: 200, s: 40, e: 190 },
        gap: { start: 60, len: 70 },
      },
      { a: 2, b: 3, same: false, edge: { vertical: false, at: 190, s: 200, e: 290 } },
    ],
  };
  const narrow = narrowParts(result, rooms, 300);
  assert.deepEqual(narrow.get(1), { into: 0, len: 200, vertical: false });
  assert.deepEqual(narrow.get(3), { drop: true }, '벽 너머의 좁은 조각은 넣지 않는다');
  assert.equal(narrow.has(2), false, '90cm 드레스룸은 그대로 넣는다');
  const spec = planSpec(result, rooms, 300);
  assert.deepEqual(
    spec.rooms.map((r) => [r.name, r.box]),
    [
      ['주방', { x: 0, y: 0, w: 200, d: 300 }],
      ['드레스룸', { x: 200, y: 40, w: 90, d: 150 }],
    ],
  );
  assert.equal(spec.skipped.length, 1);
  assert.equal(spec.links.length, 1, '주방–드레스룸 문');
  // 주방을 끄면 띠도 합칠 곳이 없어 빠진다.
  const off = narrowParts(
    result,
    rooms.map((r, i) => (i === 0 ? { ...r, keep: false } : r)),
    300,
  );
  assert.deepEqual(off.get(1), { drop: true });
  const { state } = buildStartPlan(spec, { source: '평면도 사진에서 읽은 크기' });
  assert.deepEqual(
    spaces(state).map((r) => [r.name, r.room.w]),
    [
      ['주방', 2],
      ['드레스룸', 0.9],
    ],
  );
});
