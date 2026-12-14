import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { bodyMeasurements, defaultAvatar } from './avatar.js';
import { avatarModel, walkingFigure } from './avatar-three.js';
import { freshState, validateState } from './data.js';
import { setAvatar } from './app/ops.js';
import { walkBody, bodyBlocked, turnBody, gapPairs, gapStart } from './app/walk-body.js';
import { stepWalk, coversPlayer } from './app/walk.js';

const profile = { shoulderCm: 52.5, depthCm: 24 };
const emptyWorld = () => ({
  walls: [],
  blockers: [],
  items: [],
  rooms: [],
  box: { x0: -5, x1: 5, z0: -5, z1: 5 },
});

test('체형 치수는 저장 파일·복원과 키 변경에 보존하고 명시적으로 추정으로 되돌린다', () => {
  const state = freshState();
  const legacy = structuredClone(state);
  delete legacy.avatar.shoulderCm;
  delete legacy.avatar.depthCm;
  assert.deepEqual(bodyMeasurements(170, validateState(legacy).avatar), {
    width: 44,
    depth: 26,
    custom: false,
  });
  setAvatar(state, profile);
  setAvatar(state, { height: 180 });
  assert.deepEqual(bodyMeasurements(180, validateState(JSON.parse(JSON.stringify(state))).avatar), {
    width: 52.5,
    depth: 24,
    custom: true,
  });
  setAvatar(state, { shoulderCm: null, depthCm: null });
  assert.deepEqual(bodyMeasurements(180, state.avatar), { width: 47, depth: 27, custom: false });
});

test('부분 치수·문자·극단값 저장본은 거절하고 실패한 설정은 상태를 바꾸지 않는다', () => {
  for (const invalid of [
    { shoulderCm: 50 },
    { depthCm: 30 },
    { shoulderCm: '50', depthCm: 30 },
    { shoulderCm: 19, depthCm: 30 },
    { shoulderCm: 81, depthCm: 30 },
    { shoulderCm: 50, depthCm: 9 },
    { shoulderCm: 50, depthCm: 61 },
    { shoulderCm: Infinity, depthCm: 30 },
    { shoulderCm: 50, depthCm: NaN },
  ]) {
    const state = freshState();
    const before = structuredClone(state.avatar);
    assert.throws(() => setAvatar(state, invalid), /어깨 너비.*몸통 두께/);
    assert.deepEqual(state.avatar, before);
    state.avatar = { ...defaultAvatar(), ...invalid };
    assert.throws(() => validateState(state), /어깨 너비.*몸통 두께/);
  }
  const state = freshState();
  setAvatar(state, { shoulderCm: 20, depthCm: 10 });
  setAvatar(state, { shoulderCm: 80, depthCm: 60 });
  assert.equal(validateState(state).avatar.shoulderCm, 80);
});

test('설정한 타원으로 걷기·회전 판정을 하고 옆걸음에만 좁은 틈을 지난다', () => {
  const world = emptyWorld();
  world.blockers = [
    { x0: -2, x1: -0.175, z0: -1, z1: 1 },
    { x0: 0.175, x1: 2, z0: -1, z1: 1 },
  ];
  const front = walkBody(170, 0, profile),
    side = walkBody(170, Math.PI / 2, profile);
  assert.deepEqual([front.width, front.depth], [52.5, 24]);
  assert.equal(bodyBlocked(world, 0, 0, front), true);
  assert.equal(bodyBlocked(world, 0, 0, side), false);
  assert.equal(turnBody(world, { x: 0, z: 0 }, side, 170, Math.PI, profile), null);
  const start = { x: 0, z: 1.4 };
  assert.ok(stepWalk(world, start, 0, -2, front).z > 1);
  assert.ok(stepWalk(world, start, 0, -2, side).z < 0);
  const turned = turnBody(emptyWorld(), start, front, 170, Math.PI / 2, profile);
  assert.deepEqual([turned.width, turned.depth], [52.5, 24]);
  assert.equal(coversPlayer({ x: 0, z: 0 }, { x0: -0.1, x1: 0.1, z0: 0.2, z1: 0.4 }, front), false);
  assert.equal(coversPlayer({ x: 0, z: 0 }, { x0: -0.1, x1: 0.1, z0: 0.2, z1: 0.4 }, side), true);
});

test('통행 후보는 작은 틈·큰 틈·소수 폭을 보존하고 대상 틈 이동은 같은 쌍만 고른다', () => {
  const make = (id, x0, x1, roomId = 'r') => ({
    id,
    roomId,
    name: id,
    h: 1,
    x0,
    x1,
    z0: -0.5,
    z1: 0.5,
  });
  for (const gap of [0.05, 0.438, 1.2]) {
    const world = emptyWorld();
    world.items = [make('a', -1, 0), make('b', gap, gap + 1)];
    world.rooms = [{ roomId: 'r', x0: -3, x1: 3, z0: -3, z1: 3 }];
    world.blockers = world.items;
    assert.equal(gapPairs(world.items).length, 1);
    assert.equal(gapPairs(world.items)[0].cm, Math.round(gap * 10000) / 100);
    const targeted = gapStart(world, 170, profile, { roomId: 'r', a: 'b', b: 'a' });
    assert.equal(targeted.cm, Math.round(gap * 10000) / 100);
    assert.deepEqual(targeted.names, ['a', 'b']);
    if (gap < 0.1 || gap > 0.9) assert.equal(gapStart(world, 170, profile), null);
    assert.equal(gapStart(world, 170, profile, { roomId: 'r', a: 'a', b: 'missing' }), null);
  }
  const items = [make('a', -1, 0), make('b', 1.2, 2.2), make('middle', 0.4, 0.8)];
  assert.equal(
    gapPairs(items).some(({ a, b }) => a.id === 'a' && b.id === 'b'),
    false,
  );
  assert.equal(gapPairs([make('a', -1, 0), make('b', 0.35, 1.35, 'other')]).length, 0);
});

test('서 있는 3D와 3인칭 모형은 같은 체형을 반영하며 키를 유지한다', () => {
  const state = freshState();
  state.avatar = {
    ...defaultAvatar(),
    ...profile,
    enabled: true,
    roomId: state.roomId,
    x: 0,
    z: 0,
  };
  const model = avatarModel(state),
    walk = walkingFigure(1.7, null, state.avatar).body;
  assert.equal(model.scale.x, walk.scale.x);
  const footprint = walk.children.find((child) => child.geometry?.type === 'CircleGeometry');
  assert.ok(Math.abs(footprint.scale.x * walk.scale.x * 200 - profile.shoulderCm) < 1e-6);
  assert.ok(Math.abs(footprint.scale.y * 200 - profile.depthCm) < 1e-6);
  assert.ok(Math.abs(new Box3().setFromObject(model).max.y - 1.7) < 0.01);
});
