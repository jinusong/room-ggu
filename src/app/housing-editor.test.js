import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSING_PLANS, housingStorageKey } from './housing-plans.js';
import { addHousingItem } from './housing-layout.js';
import { buildHousingPlan } from './ops.js';
import { makeItem, spaces, validateState, switchRoom, layoutWarnings } from '../data.js';
import { floorplanWarnings, connections } from '../floorplan.js';
import { validateHousingPlan, mirrorHousingStructure } from './housing-plan-schema.js';

for (const p of HOUSING_PLANS) {
  test(`${p.type}는 원래 가구를 보존하고 5개 편집 공간과 3D 구조를 만든다`, () => {
    const bed = addHousingItem(p, [], 'bed', 100, 200);
    const original = JSON.stringify(bed);
    const s = buildHousingPlan(p.id, [bed]);
    assert.deepEqual(
      s.items.find((i) => i.id === bed.id),
      bed,
    );
    assert.equal(JSON.stringify(bed), original);
    assert.equal(s.room.w, p.structure.placement.w / 100);
    assert.equal(s.room.d, p.structure.placement.d / 100);
    const list = spaces(s);
    assert.equal(list.length, 5);
    assert.equal(floorplanWarnings(list, s.floorplan).size, 0);
    assert.equal(connections(list, s.floorplan).filter((d) => !d.closed).length, 4);
    assert.ok(list.some((r) => r.room.type === 'bathroom' && r.items.length));
    assert.ok(list.some((r) => r.room.windows.length));
    assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))), s);
    assert.equal(housingStorageKey(p), `room-ggu-housing-s12-v1-${p.type}`);
    const empty = buildHousingPlan(p.id, []);
    for (const r of spaces(empty)) {
      switchRoom(empty, r.roomId);
      assert.equal(layoutWarnings(empty).all.size, 0, r.name + ' 설비 초안 충돌');
    }
  });
  test(`${p.type} 편집용 좌표도 원본과 함께 반전하고 잘못된 좌표를 거절한다`, () => {
    const mirrored = { ...p, structure: mirrorHousingStructure(p.structure, p.width) };
    assert.doesNotThrow(() => validateHousingPlan(mirrored));
    const invalid = structuredClone(p);
    invalid.structure.editorRooms[0].box.w = 2000;
    assert.throws(() => validateHousingPlan(invalid));
  });
}
test('잘못된 도면·가구는 편집기로 가져오지 않는다', () => {
  assert.throws(() => buildHousingPlan('unknown', []));
  assert.throws(() => buildHousingPlan(HOUSING_PLANS[0].id, [{ id: 'bad' }]));
});

test('가구 100개를 불러올 때 추가 설비 때문에 원본 가구를 잃지 않는다', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({
    ...makeItem('chair'),
    dims: [1, 82, 1],
    x: ((i % 10) - 4.5) * 0.03,
    z: (Math.floor(i / 10) - 4.5) * 0.03,
  }));
  const s = buildHousingPlan(HOUSING_PLANS[0].id, items);
  assert.equal(s.items.length, 100);
  assert.deepEqual(s.items, items);
});
