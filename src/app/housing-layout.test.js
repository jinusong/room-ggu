import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSING_PLANS } from './housing-plans.js';
import {
  addHousingItem,
  housingRoom,
  horizontalClearances,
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

test('양옆 여유 폭은 같은 줄에서 가장 가까운 가구와 고정 구조까지 잰다', () => {
  const plan = HOUSING_PLANS[1];
  const item = { id: 'desk', dims: [40, 70, 80], x: 0, z: 0, angle: 0 };
  const chair = { id: 'chair', dims: [20, 50, 20], x: 0.15, z: -0.65, angle: 0 };
  const offLine = { ...chair, id: 'other', x: -0.8, z: -0.52 };
  const passage = housingRoom(plan).obstacles.find((o) => o.name === '발코니 출입구');
  const gaps = horizontalClearances(plan, [item, chair, offLine], item);
  assert.equal(gaps[0].cm, 15);
  assert.equal(gaps[1].cm, Math.round((passage.z - passage.dims[2] / 200 - 0.4) * 100));
  assert.equal(horizontalClearances(plan, [chair], { ...item, angle: 90 })[0].cm, 35);
  assert.equal(horizontalClearances(plan, [{ ...chair, z: -0.5 }], item)[0].cm, 0);
});
