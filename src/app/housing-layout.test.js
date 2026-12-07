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

test('배치 링크는 가구 종류·치수·위치·회전·색을 담고 도면 검증을 거쳐 복원한다', async () => {
  const { layoutHash, readLayoutHash } = await import('./housing-layout.js');
  for (const plan of HOUSING_PLANS) {
    const bed = addHousingItem(plan, [], 'bed', 100, 200);
    const desk = { ...addHousingItem(plan, [bed], 'desk', 120.5, 60), color: '#83917d' };
    const hash = layoutHash([bed, desk]);
    assert.match(hash, /^#v=1&bed=100x200@/);
    const back = readLayoutHash(plan, hash).items;
    assert.deepEqual(
      back.map((i) => [i.type, i.dims[0], i.dims[2], i.angle, i.color]),
      [
        ['bed', 100, 200, bed.angle, bed.color],
        ['desk', 120.5, 60, desk.angle, '#83917d'],
      ],
    );
    assert.ok(Math.abs(back[0].x - bed.x) < 0.001 && Math.abs(back[1].z - desk.z) < 0.001);
    assert.equal(back[0].sources[0], '배치 링크');
    assert.equal(readLayoutHash(plan, '#bed=100x200'), null);
    assert.match(readLayoutHash(plan, '#v=1&sofa=100x200@0,0,0').error, /읽지 못했어요/);
    assert.match(readLayoutHash(plan, '#v=1&bed=100x200@40,0,0').error, /맞지 않아요/);
  }
});

test('주방 통로를 막은 저장본은 지우지 않고 불러와 알리며 새 배치는 통로를 비운다', async () => {
  const { blockedPassages } = await import('./housing-layout.js');
  for (const plan of HOUSING_PLANS) {
    const passage = housingRoom(plan).obstacles.find((o) => o.name === '주방 통로');
    assert.ok(passage?.passage);
    const desk = {
      ...addHousingItem(plan, [], 'desk', 60, 40),
      x: passage.x,
      z: passage.z,
      angle: 0,
    };
    assert.match(placementIssue(plan, [], desk), /주방 통로/);
    const restored = restoreHousingItems(plan, JSON.stringify([desk]));
    assert.equal(restored.length, 1);
    assert.deepEqual(
      blockedPassages(plan, restored).map((b) => b.name),
      ['주방 통로'],
    );
    const placed = addHousingItem(plan, [], 'desk', 60, 40);
    assert.deepEqual(blockedPassages(plan, [placed]), []);
  }
});
