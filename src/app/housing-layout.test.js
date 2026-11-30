import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSING_PLANS } from './housing-plans.js';
import {
  addHousingItem,
  housingRoom,
  nearestHousingSpot,
  placementIssue,
  restoreHousingItems,
} from './housing-layout.js';

for (const plan of HOUSING_PLANS) {
  test(plan.type + '에서 싱글 침대와 책상을 놓고 고정 구조를 피해 돌린다', () => {
    const bed = addHousingItem(plan, [], 'bed', 100, 200);
    const desk = addHousingItem(plan, [bed], 'desk', 120, 60);
    const items = [bed, desk];
    for (const i of items) assert.equal(placementIssue(plan, items, i), '');
    const rotated = nearestHousingSpot(plan, [bed], { ...bed, angle: (bed.angle + 90) % 360 });
    assert.ok(rotated);
    assert.equal(placementIssue(plan, [bed], rotated), '');
    assert.deepEqual(restoreHousingItems(plan, JSON.stringify(items)), items);
    assert.throws(() => addHousingItem(plan, items, 'bed', 900, 900), /빈자리/);
    const { obstacles } = housingRoom(plan);
    const passage = obstacles.find((o) => o.name === '발코니 출입구');
    assert.match(
      placementIssue(plan, [], { ...desk, x: passage.x, z: passage.z, dims: [10, 50, 10] }),
      /발코니/,
    );
    assert.throws(() => restoreHousingItems(plan, JSON.stringify([bed, bed])), /위치/);
    assert.throws(() => restoreHousingItems(plan, JSON.stringify([{ ...bed, x: 20 }])), /위치/);
  });
}
