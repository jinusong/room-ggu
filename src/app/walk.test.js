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
} from './walk.js';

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
