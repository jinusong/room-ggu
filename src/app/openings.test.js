import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, makeItem } from '../data.js';
import { addSpace, switchSpace } from './ops.js';
import {
  openingScene,
  openingPose,
  openingLimit,
  openingSimulation,
  openingFootprint,
} from './openings.js';

const item = (type, patch = {}) => ({ ...makeItem(type), ...patch });
const sceneFor = (items, room = { w: 4, d: 4, h: 2.4 }) => {
  const state = freshState();
  Object.assign(state.room, room);
  state.items = items;
  return openingScene(state);
};
const near = (actual, expected, tolerance = 0.011) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} should be within ${tolerance} of ${expected}`,
  );

test('empty rooms and open passages have no fabricated opening targets', () => {
  const state = freshState();
  assert.equal(openingScene(state).targets.length, 0);
  const first = state.roomId;
  addSpace(state, 'bathroom', 'right');
  state.floorplan.doors = [{ rooms: [first, state.roomId], open: true }];
  assert.equal(openingScene(state).targets.length, 0);
  assert.equal(openingScene(state, 'deleted').room, null);
});

test('drawer stops at the first furniture edge, not only the final pose', () => {
  const drawer = item('dresser', { dims: [80, 80, 50], name: '서랍장' });
  const chair = item('chair', { dims: [40, 80, 40], z: 0.65, name: '앞 의자' });
  const scene = sceneFor([drawer, chair]);
  const target = scene.targets[0];
  const limit = openingLimit(scene, target);
  assert.equal(limit.obstacle.id, chair.id);
  near(limit.amount / 100, 0.2);
  const sim = openingSimulation(scene, target, 100);
  assert.equal(sim.blocked, true);
  assert.ok(sim.pose.amount < limit.amount);
  assert.equal(openingSimulation(scene, target, 0).blocked, false);
});

for (const [angle, x, z] of [
  [0, 0, 0.65],
  [90, 0.65, 0],
  [180, 0, -0.65],
  [270, -0.65, 0],
  [45, Math.SQRT1_2 * 0.65, Math.SQRT1_2 * 0.65],
]) {
  test(`drawer front and collision follow furniture rotation ${angle}°`, () => {
    const drawer = item('dresser', { dims: [80, 80, 50], angle });
    const obstacle = item('chair', { dims: [40, 80, 40], x, z, angle });
    const scene = sceneFor([drawer, obstacle]);
    near(openingLimit(scene, scene.targets[0]).amount / 100, 0.2);
  });
}

test('rotated footprint avoids a false AABB collision', () => {
  const state = sceneFor([
    item('dresser', { dims: [10, 80, 30] }),
    item('chair', { dims: [100, 80, 10], angle: 45, x: 0.4, z: 0.25 }),
  ]);
  // The bounding box overlaps the drawer, but its narrow rotated strip does not.
  assert.equal(openingLimit(state, state.targets[0]), null);
});

test('drawer hits wall at a known distance and never changes the saved layout', () => {
  const state = freshState();
  state.items = [item('dresser', { dims: [80, 80, 50], z: 1.6 })];
  Object.assign(state.room, { w: 4, d: 4 });
  const before = JSON.stringify(state);
  const scene = openingScene(state),
    target = scene.targets[0];
  const limit = openingLimit(scene, target);
  assert.equal(limit.obstacle.wall, true);
  near(limit.amount / 100, 0.15);
  openingSimulation(scene, target, 100);
  assert.equal(JSON.stringify(state), before);
});

test('hinged storage panels and hinge changes use the actual front of the rotated item', () => {
  const scene = sceneFor([item('wardrobe', { dims: [100, 200, 60], angle: 90 })]);
  const target = scene.targets[0];
  assert.equal(target.panels, 2);
  near(target.leafWidth, 0.5);
  const left = openingPose(target, 100, { panel: 0 });
  const right = openingPose(target, 100, { panel: 1, hinge: 'right' });
  near(left.hinge[0], 0.3);
  near(left.hinge[1], 0.5);
  near(left.tip[0], 0.8);
  near(left.tip[1], 0.5);
  near(right.hinge[0], 0.3);
  near(right.hinge[1], -0.5);
});

test('door sweep catches an obstacle that the fully open leaf has passed', () => {
  const target = {
    kind: 'door',
    max: 90,
    opening: { x: 0.5, z: 0, vertical: false, width: 1, side: 1 },
  };
  const obstacle = item('chair', { dims: [4, 80, 4], x: 0.7, z: 0.7, name: '작은 장애물' });
  const scene = {
    walls: [],
    items: [
      { item: obstacle, id: obstacle.id, name: obstacle.name, polygon: openingFootprint(obstacle) },
    ],
  };
  const limit = openingLimit(scene, target);
  assert.equal(limit.obstacle.name, '작은 장애물');
  assert.ok(limit.amount > 40 && limit.amount < 50);
  assert.equal(openingLimit(scene, target, { reverse: true }), null);
});

test('a wall-mounted hinge does not cause a false early stop', () => {
  const target = {
    kind: 'door',
    max: 90,
    opening: { x: 0.15, z: 0, vertical: false, width: 0.3, side: 1 },
  };
  const scene = {
    items: [],
    walls: [
      {
        name: '벽',
        wall: true,
        segment: [
          [0, -1],
          [0, 1],
        ],
      },
    ],
  };
  const limit = openingLimit(scene, target);
  // The leaf only lies along the wall at 90°, not when its trimmed hinge
  // section comes within the sweep's 4 mm safety band at approximately 66°.
  assert.ok(limit.amount >= 89.5);
  const cupboard = sceneFor([
    item('shoe_cabinet', {
      dims: [30, 110, 110],
      x: -1.85,
      z: -0.25,
    }),
  ]);
  assert.ok(openingLimit(cupboard, cupboard.targets[0]).amount >= 89.5);
});

test('room doors check the adjacent room and honor the stored swing direction', () => {
  const state = freshState();
  const first = state.roomId;
  addSpace(state, 'bathroom', 'right');
  const second = state.roomId;
  switchSpace(state, first);
  let scene = openingScene(state, first);
  const target = scene.targets[0],
    end = openingPose(target, 50);
  const owner = scene.rooms.find((r) => end.tip[0] > r.bounds.left && end.tip[0] < r.bounds.right);
  const block = item('chair', {
    dims: [5, 80, 5],
    x: end.tip[0] - owner.position.x,
    z: end.tip[1] - owner.position.z,
  });
  if (owner.roomId === state.roomId) state.items.push(block);
  else state.otherRooms.find((r) => r.roomId === owner.roomId).items.push(block);
  scene = openingScene(state, first);
  assert.equal(openingLimit(scene, scene.targets[0]).obstacle.id, block.id);
  state.floorplan.doors = [{ rooms: [first, second], flip: true }];
  scene = openingScene(state, first);
  assert.equal(openingLimit(scene, scene.targets[0]), null);
});

test('small floor mats are excluded and progress is bounded', () => {
  const scene = sceneFor([item('dresser'), item('rug', { z: 0.3, dims: [200, 2, 200] })]);
  assert.equal(openingLimit(scene, scene.targets[0]), null);
  assert.equal(openingPose(scene.targets[0], -4).amount, 0);
  assert.equal(openingPose(scene.targets[0], 400).amount, scene.targets[0].max);
});
