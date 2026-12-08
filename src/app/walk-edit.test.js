import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStartPlan, walkPlacement, walkRemove, WALK_REASONS, MAX_ITEMS } from './ops.js';
import { LH_PLANS, LH_SOURCE, pickById } from './start-plans.js';
import { spaces, layoutWarnings } from '../data.js';
import {
  walkWorld,
  rayDir,
  rayBox,
  aimAt,
  holdSpot,
  coversPlayer,
  snap,
  REACH,
  roomAt,
} from './walk.js';

const house = (id = 'lh-36', picks = ['bed-super', 'desk', 'chair', 'sofa', 'wardrobe']) =>
  buildStartPlan(
    LH_PLANS.find((p) => p.id === id),
    { source: LH_SOURCE, furniture: picks.map(pickById) },
  ).state;
const find = (state, name) => {
  for (const r of spaces(state)) {
    const item = r.items.find((i) => i.name === name);
    if (item) return { room: r, item };
  }
  return null;
};
// 가구 가운데를 눈높이에서 바라보는 자리와 방향
const facing = (world, rec, dist) => {
  const cx = (rec.x0 + rec.x1) / 2,
    cz = (rec.z0 + rec.z1) / 2,
    room = world.rooms.find((r) => r.roomId === rec.roomId);
  let vx = (room.x0 + room.x1) / 2 - cx,
    vz = (room.z0 + room.z1) / 2 - cz;
  const L = Math.hypot(vx, vz) || 1;
  const pos = { x: cx + (vx / L) * dist, z: cz + (vz / L) * dist };
  const yaw = Math.atan2(-(cx - pos.x), -(cz - pos.z));
  const pitch = Math.atan2(rec.h / 2 - 1.58, Math.hypot(cx - pos.x, cz - pos.z));
  return { o: { x: pos.x, y: 1.58, z: pos.z }, d: rayDir(yaw, pitch), pos, yaw, pitch };
};

test('조준 반직선은 축에 나란한 상자와 만나는 첫 거리를 준다', () => {
  const o = { x: 0, y: 1, z: 0 };
  assert.equal(
    rayBox(o, { x: 0, y: 0, z: -1 }, { x0: -1, x1: 1, y0: 0, y1: 2, z0: -3, z1: -2 }),
    2,
  );
  assert.equal(
    rayBox(o, { x: 0, y: 0, z: 1 }, { x0: -1, x1: 1, y0: 0, y1: 2, z0: -3, z1: -2 }),
    Infinity,
  );
  // 높이 밖을 지나면 만나지 않는다.
  assert.equal(
    rayBox(o, { x: 0, y: 0, z: -1 }, { x0: -1, x1: 1, y0: 0, y1: 0.5, z0: -3, z1: -2 }),
    Infinity,
  );
  // yaw 0은 -z, pitch가 음수면 아래를 본다.
  const d = rayDir(0, -0.5);
  assert.ok(d.z < 0 && d.y < 0 && Math.abs(d.x) < 1e-9);
});

test('바라본 가구를 고르고 벽 너머나 손이 닿지 않는 가구는 고르지 않는다', () => {
  const state = house();
  const world = walkWorld(state);
  const sofa = world.items.find((i) => i.name === '2인 소파');
  const near = facing(world, sofa, 1.5);
  assert.equal(aimAt(world, near.o, near.d).item?.id, sofa.id);
  // 손이 닿는 거리보다 멀면 고르지 않는다.
  assert.equal(aimAt(world, near.o, near.d, { reach: 0.8 }).item, null);
  // 다른 방에서 벽을 사이에 두고 보면 고르지 않는다.
  const bed = world.items.find((i) => i.name === '슈퍼싱글 침대');
  const living = world.rooms.find((r) => r.roomId === sofa.roomId);
  const o = { x: (living.x0 + living.x1) / 2, y: 1.58, z: (living.z0 + living.z1) / 2 };
  const bx = (bed.x0 + bed.x1) / 2,
    bz = (bed.z0 + bed.z1) / 2;
  const yaw = Math.atan2(-(bx - o.x), -(bz - o.z));
  const hit = aimAt(world, o, rayDir(yaw, Math.atan2(0.3 - 1.58, Math.hypot(bx - o.x, bz - o.z))));
  assert.notEqual(hit.item?.id, bed.id, '벽 너머 침대는 고르지 않는다');
  // 들고 있는 가구는 조준에서 뺀다.
  assert.notEqual(aimAt(world, near.o, near.d, { ignore: sofa.id }).item?.id, sofa.id);
});

test('들고 있을 때는 바라본 바닥, 위를 보면 앞쪽 벽 앞에 놓을 자리를 잡는다', () => {
  const world = walkWorld(house());
  const living = world.rooms.find((r) => r.name === '거실');
  const pos = { x: (living.x0 + living.x1) / 2, z: living.z1 - 0.5 };
  const down = holdSpot(world, pos, 1.58, 0, -Math.atan2(1.58, 1.2));
  assert.ok(Math.abs(down.x - pos.x) < 0.01 && Math.abs(pos.z - down.z - 1.2) < 0.02);
  const up = holdSpot(world, pos, 1.58, 0, 0.4);
  assert.ok(roomAt(world, up.x, up.z), '위를 봐도 집 안 바닥');
  assert.ok(pos.z - up.z <= 1.6 + 1e-6 && pos.z - up.z >= 0.6 - 1e-6);
  assert.ok(
    coversPlayer(pos, { x0: pos.x - 0.1, x1: pos.x + 0.1, z0: pos.z - 0.1, z1: pos.z + 0.1 }),
  );
  assert.equal(
    coversPlayer(pos, { x0: pos.x + 1, x1: pos.x + 2, z0: pos.z, z1: pos.z + 1 }),
    false,
  );
  assert.equal(snap(0.123), 0.1);
  assert.equal(snap(-0.476), -0.5);
});

test('1인칭에서 옮기기·다른 공간으로 옮기기·새로 놓기는 2D와 같은 기준으로 판정한다', () => {
  const state = house();
  const before = structuredClone(state);
  const sofa = find(state, '2인 소파');
  const bedroom = spaces(state).find((r) => r.name === '침실');
  // 제자리는 그대로 놓인다.
  const same = walkPlacement(state, {
    id: sofa.item.id,
    from: sofa.room.roomId,
    to: sofa.room.roomId,
    x: sofa.item.x,
    z: sofa.item.z,
    angle: sofa.item.angle,
  });
  assert.equal(same.status, 'fits');
  assert.deepEqual(state, before, '판정은 입력 상태를 바꾸지 않는다');
  // 침대 위에 놓으면 겹친다.
  const bed = find(state, '슈퍼싱글 침대');
  const onBed = walkPlacement(state, {
    id: sofa.item.id,
    from: sofa.room.roomId,
    to: bed.room.roomId,
    x: bed.item.x,
    z: bed.item.z,
    angle: 0,
  });
  assert.equal(onBed.status, 'overlap');
  assert.equal(WALK_REASONS[onBed.status], '다른 가구와 겹쳐서 놓을 수 없어요.');
  // 발코니(깊이 1.4m)에 160cm를 세로로 돌려 넣으면 공간보다 크다.
  const balcony = spaces(state).find((r) => r.name === '발코니');
  assert.equal(
    walkPlacement(state, {
      id: sofa.item.id,
      from: sofa.room.roomId,
      to: balcony.roomId,
      x: 0,
      z: 0,
      angle: 90,
    }).status,
    'oversize',
  );
  // 침실 의자를 거실 빈자리로 옮기면 침실에서 빠지고 거실에 들어간다.
  const chair = find(state, '의자');
  const living = spaces(state).find((r) => r.name === '거실');
  let moved = null;
  for (let x = -1.5; x <= 1.5 && !moved; x += 0.1)
    for (let z = -1.5; z <= 1.5 && !moved; z += 0.1) {
      const r = walkPlacement(state, {
        id: chair.item.id,
        from: chair.room.roomId,
        to: living.roomId,
        x,
        z,
        angle: 0,
      });
      if (r.status === 'fits') moved = r;
    }
  assert.ok(moved, '거실 어딘가에는 의자가 들어간다');
  const after = moved.state;
  assert.equal(find(after, '의자').room.name, '거실');
  assert.equal(find(after, '의자').item.id, chair.item.id, '같은 가구 ID를 유지한다');
  assert.equal(
    spaces(after)
      .find((r) => r.name === '침실')
      .items.some((i) => i.name === '의자'),
    false,
  );
  assert.equal(after.roomId, state.roomId, '고른 공간은 그대로다');
  const out = walkPlacement(state, {
    id: sofa.item.id,
    from: sofa.room.roomId,
    to: sofa.room.roomId,
    x: 30,
    z: 0,
    angle: 0,
  });
  assert.ok(Math.abs(out.item.x) < sofa.room.room.w / 2, '벽 밖 좌표는 벽 안으로 당긴다');
  // 새 가구(아래 칸)는 새 ID로 들어가고 1인칭 기본 크기 출처를 남긴다.
  let added = null;
  for (let x = -1.5; x <= 1.5 && !added; x += 0.1)
    for (let z = -1.5; z <= 1.5 && !added; z += 0.1) {
      const r = walkPlacement(state, {
        pick: pickById('chair'),
        to: bedroom.roomId,
        x,
        z,
        angle: 45,
      });
      if (r.status === 'fits') added = r;
    }
  const chairs = spaces(added.state)
    .flatMap((r) => r.items)
    .filter((i) => i.name === '의자');
  assert.equal(chairs.length, 2);
  const fresh = chairs.find((c) => c.sources[0] === '1인칭 기본 크기');
  assert.ok(fresh && fresh.id !== find(state, '의자').item.id);
  assert.equal(fresh.angle % 90, 0, '각도는 90° 단위로 맞춘다');
  // 없는 공간에는 놓지 않는다.
  assert.equal(
    walkPlacement(state, { pick: pickById('chair'), to: 'nope', x: 0, z: 0 }).status,
    'outside',
  );
});

test('공간이 가득 차면 새로 놓지 않고, 빼기는 다른 공간의 가구도 빼며 고른 공간을 바꾸지 않는다', () => {
  const state = house('lh-26');
  const bedroom = spaces(state).find((r) => r.name === '거실·침실');
  const target =
    state.roomId === bedroom.roomId
      ? state
      : state.otherRooms.find((r) => r.roomId === bedroom.roomId);
  while (target.items.length < MAX_ITEMS)
    target.items.push({ ...target.items[0], id: `fill-${target.items.length}` });
  assert.equal(
    walkPlacement(state, { pick: pickById('chair'), to: bedroom.roomId, x: 0, z: 0 }).status,
    'full',
  );
  const s2 = house();
  const wardrobe = find(s2, '옷장');
  const r = walkRemove(s2, wardrobe.room.roomId, find(s2, '옷장').item.id);
  assert.equal(find(r.state, '옷장'), null);
  assert.equal(r.state.roomId, s2.roomId);
  assert.ok(find(s2, '옷장'), '입력 상태는 그대로다');
  assert.throws(() => walkRemove(s2, wardrobe.room.roomId, 'nope'), /찾지 못했어요/);
});
