import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStartPlan } from './ops.js';
import { LH_PLANS, LH_SOURCE, FURNITURE_OPTIONS } from './start-plans.js';
import { houseLayout } from '../house-geometry.js';
import {
  RADIUS,
  eyeHeight,
  seatedEye,
  walkWorld,
  blocked,
  stepWalk,
  startSpot,
  seatAhead,
  sitView,
  standUp,
  roomAt,
  reachable,
} from './walk.js';
import { bodyBlocked, walkBody, turnBody, gapStart } from './walk-body.js';
import { setDoor } from './ops.js';
import { spaces } from '../data.js';
import { connections } from '../floorplan.js';

const pick = (...ids) => ids.map((id) => FURNITURE_OPTIONS.find((o) => o.id === id));
const house = (id = 'lh-26', furniture = pick('bed-super', 'desk', 'chair', 'sofa')) =>
  buildStartPlan(
    LH_PLANS.find((p) => p.id === id),
    { source: LH_SOURCE, furniture },
  ).state;

test('눈높이는 키에 따라, 앉으면 앉는 면 높이에 따라 정한다', () => {
  assert.ok(Math.abs(eyeHeight(170) - 1.581) < 0.001);
  assert.ok(seatedEye(170, 0.45) < eyeHeight(170) - 0.3);
  assert.ok(eyeHeight(190) > eyeHeight(160));
});

test('시작 자리는 현관의 빈자리이고 방 안이다', () => {
  const w = walkWorld(house());
  const s = startSpot(w);
  assert.ok(!blocked(w, s.x, s.z));
  assert.equal(roomAt(w, s.x, s.z).type, 'entry');
  assert.ok(Number.isFinite(s.yaw));
});

test('네 방향 바깥벽을 뚫고 나가지 못하고 벽을 따라 미끄러진다', () => {
  // 3D 모형은 앞쪽 벽을 12cm로 낮춰 보여 주지만, 걷기에서는 모든 벽이 막는다.
  const w = walkWorld(house('lh-26', []));
  const living = w.rooms.find((r) => r.name === '거실·침실');
  const c = { x: (living.x0 + living.x1) / 2, z: (living.z0 + living.z1) / 2 };
  for (const [dx, dz] of [
    [10, 0],
    [-10, 0],
    [0, 10],
  ]) {
    const to = stepWalk(w, c, dx, dz);
    assert.ok(roomAt(w, to.x, to.z), `${dx},${dz} 방향으로 집 밖에 나감`);
    assert.ok(to.x < living.x1 - RADIUS + 0.01 && to.x > living.x0 + RADIUS - 0.01);
  }
  // 발코니 쪽(아래)은 문으로 이어져 발코니로 나갈 수 있지만 발코니 바깥벽에서 멈춘다.
  const down = stepWalk(w, c, 0, 10);
  assert.ok(down.z < Math.max(...w.rooms.map((r) => r.z1)));
  // 대각선으로 밀면 벽 앞에서 다른 축으로 미끄러진다.
  const wall = stepWalk(w, c, 10, 0);
  const slide = stepWalk(w, wall, 1, -0.5);
  assert.ok(Math.abs(slide.z - wall.z) > 0.3, '벽을 따라 미끄러짐');
});

test('문으로는 다른 방에 들어간다', () => {
  const w = walkWorld(house('lh-26', []));
  const layout = houseLayout(house('lh-26', []));
  const door = layout.openings.find((o) => !o.exterior && o.roomIds.length === 2);
  assert.ok(door, '방 사이 문');
  // 문 한쪽에서 반대쪽으로 1m 지나간다.
  const [ax, az] = door.vertical ? [door.x - 0.5, door.z] : [door.x, door.z - 0.5];
  const [dx, dz] = door.vertical ? [1, 0] : [0, 1];
  const from = roomAt(w, ax, az);
  const to = stepWalk(w, { x: ax, z: az }, dx, dz);
  assert.notEqual(roomAt(w, to.x, to.z)?.roomId, from?.roomId);
});

test('바라보는 의자에 앉으면 눈이 낮아지고 일어서면 빈자리에 선다', () => {
  const state = house();
  const w = walkWorld(state);
  const chair = w.seats.find((s) => s.type === 'chair');
  assert.ok(chair, '의자');
  // 의자 앞 1m에서 의자를 바라본다.
  const [fx, fz] = [
    Math.sin((chair.item.angle * Math.PI) / 180),
    Math.cos((chair.item.angle * Math.PI) / 180),
  ];
  const from = { x: chair.x + fx * 0.9, z: chair.z + fz * 0.9 },
    yaw = Math.atan2(fx, fz); // 의자 쪽(-앞)을 본다
  assert.equal(seatAhead(w, from, yaw)?.id, chair.id);
  const view = sitView(chair, 170, from);
  assert.ok(view.eye < 1.3 && view.eye > 0.8, `앉은 눈높이 ${view.eye}`);
  const up = standUp(w, view, from);
  assert.ok(!blocked(w, up.x, up.z));
  // 아무것도 없는 쪽을 보면 앉을 자리가 없다.
  assert.equal(seatAhead(w, from, yaw + Math.PI), null);
});

test('침대는 다가온 쪽 가장자리에 앉아 바깥을 본다', () => {
  const w = walkWorld(house());
  const bed = w.seats.find((s) => s.bed);
  const view = sitView(bed, 170, { x: bed.x - 2, z: bed.z });
  assert.ok(view.eye < eyeHeight(170));
  assert.ok(Math.hypot(view.x - bed.x, view.z - bed.z) < 1.2);
});

test('느린 화면에서 한 번에 멀리 움직여도 벽을 뚫지 않는다', () => {
  const w = walkWorld(house('lh-26', []));
  const living = w.rooms.find((r) => r.name === '거실·침실');
  const z = (living.z0 + living.z1) / 2;
  // 뛰는 속도 2.8m/s × 0.15초 = 0.42m를 벽 바로 앞에서 여러 번 민다.
  let p = stepWalk(w, { x: (living.x0 + living.x1) / 2, z }, 10, 0);
  for (let i = 0; i < 5; i++) p = stepWalk(w, p, 0.42, 0);
  assert.equal(roomAt(w, p.x, p.z)?.name, '거실·침실');
});

test('현관이 문·통로로 집 안과 이어지지 않았으면 가장 큰 방에서 시작하고 이어졌으면 현관에서 집 안쪽 문을 본다', () => {
  const s = house(),
    entry = spaces(s).find((r) => r.room.type === 'entry');
  const linked = walkWorld(s),
    at = startSpot(linked);
  assert.equal(roomAt(linked, at.x, at.z).type, 'entry');
  const door = linked.links.find((l) => l.ids.includes(entry.roomId));
  // 바라보는 쪽(yaw 0이면 -z)이 현관에서 집 안으로 난 문을 향한다.
  const want = Math.atan2(-(door.x - at.x), -(door.z - at.z));
  assert.ok(Math.abs(Math.atan2(Math.sin(at.yaw - want), Math.cos(at.yaw - want))) < 0.01);
  // 현관의 안쪽 문을 모두 막으면 현관에 갇히지 않게 가장 큰 방에서 시작한다.
  for (const l of connections(spaces(s), s.floorplan))
    if (l.ids.includes(entry.roomId)) setDoor(s, ...l.ids, { closed: true });
  const shut = walkWorld(s);
  assert.equal(reachable(shut, entry.roomId).size, 1);
  const moved = startSpot(shut),
    big = shut.rooms.reduce((a, b) =>
      (b.x1 - b.x0) * (b.z1 - b.z0) > (a.x1 - a.x0) * (a.z1 - a.z0) ? b : a,
    );
  assert.equal(roomAt(shut, moved.x, moved.z).roomId, big.roomId);
});

test('트인 통로는 문틀 없이 지나간다', () => {
  const s = house(),
    [l] = connections(spaces(s), s.floorplan).filter(
      (c) => !c.closed && c.wall.end - c.wall.start > 1.2,
    );
  setDoor(s, ...l.ids, { open: true });
  const w = walkWorld(s),
    mid = (l.wall.start + l.wall.end) / 2;
  // 통로 가운데에서 문 폭(80cm)보다 먼 곳도 벽에 막히지 않는다.
  const along = Math.min(0.55, (l.wall.end - l.wall.start) / 2 - RADIUS - 0.05);
  const p = l.wall.vertical ? { x: l.wall.at, z: mid + along } : { x: mid + along, z: l.wall.at };
  assert.equal(
    w.walls.some(
      (b) =>
        p.x + RADIUS > b.x0 && p.x - RADIUS < b.x1 && p.z + RADIUS > b.z0 && p.z - RADIUS < b.z1,
    ),
    false,
  );
});

test('16형 책상과 침대 사이 25·35·65cm를 정면과 옆걸음으로 각각 지나 본다', () => {
  const front = walkBody(170, 0),
    side = walkBody(170, Math.PI / 2);
  assert.equal(front.width, 44);
  assert.equal(front.depth, 26);
  assert.ok(walkBody(190, 0).width > front.width);
  for (const [deskWidth, cm, straight, sideways] of [
    [200, 25, false, false],
    [190, 35, false, true],
    [160, 65, true, true],
  ]) {
    const [bed, desk] = pick('bed-super', 'desk');
    const w = walkWorld(house('lh-16', [bed, { ...desk, dims: [deskWidth, 74, 90] }]));
    const gap = gapStart(w, 170);
    assert.equal(gap.cm, cm);
    const { pos, yaw } = gap;
    const dz = -1.35 * Math.cos(yaw);
    for (const [body, pass] of [
      [front, straight],
      [side, sideways],
    ]) {
      const to = stepWalk(w, pos, 0, dz, body);
      assert.equal(Math.abs(to.z - pos.z) > 1.3, pass);
      assert.ok(!bodyBlocked(w, to.x, to.z, body));
    }
    if (cm === 35) {
      const between = stepWalk(w, pos, 0, -0.8, side);
      assert.equal(turnBody(w, between, side, 170, 0), null);
      assert.ok(turnBody(w, pos, front, 170, Math.PI / 2));
      assert.ok(bodyBlocked(w, between.x, between.z, walkBody(170, Math.PI / 4)));
    }
  }
});

test('가로 통로도 방향을 따라 판정하고 모서리만 가까우면 체험 위치를 만들지 않는다', () => {
  const items = [0, 1.35].map((z) => ({
    roomId: 'a',
    name: '책상',
    x0: 0,
    x1: 1,
    z0: z,
    z1: z + 1,
    h: 0.74,
  }));
  const w = {
    box: { x0: -3, x1: 3, z0: -3, z1: 3 },
    walls: [],
    items,
    blockers: items,
    rooms: [{ roomId: 'a', x0: -2, x1: 2, z0: -2, z1: 3 }],
  };
  const g = gapStart(w, 170);
  assert.equal(g.cm, 35);
  assert.equal(g.yaw, -Math.PI / 2);
  assert.ok(stepWalk(w, g.pos, 2, 0, walkBody(170, g.yaw)).x < 0);
  assert.ok(stepWalk(w, g.pos, 2, 0, walkBody(170, g.yaw + Math.PI / 2)).x > 1);
  const obstacle = { ...items[0], x0: 0.4, x1: 0.6, z0: 1.05, z1: 1.3 };
  assert.equal(gapStart({ ...w, items: [...items, obstacle] }, 170), null);
  items[1].x0 = 1.2;
  items[1].x1 = 2.2;
  assert.equal(gapStart(w, 170), null);
});

test('정면과 옆면이 모두 맞아도 회전하다 모서리에 닿으면 제자리에서 돌지 못한다', () => {
  const world = {
    box: { x0: -1, x1: 1, z0: -1, z1: 1 },
    walls: [{ x0: 0.12, x1: 1, z0: -1, z1: -0.12 }],
    blockers: [],
  };
  const a = walkBody(170, 0),
    b = walkBody(170, Math.PI / 2);
  assert.ok(!bodyBlocked(world, 0, 0, a));
  assert.ok(!bodyBlocked(world, 0, 0, b));
  assert.equal(turnBody(world, { x: 0, z: 0 }, a, 170, Math.PI / 2), null);
});
