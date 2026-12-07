import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, spaces, makeRoom, makeItem, validateState, layoutWarnings } from './data.js';
import { exteriorLinks, roomOpenings, OUTSIDE, assertExteriorDoors } from './floorplan.js';
import { houseLayout } from './house-geometry.js';
import { houseStructure } from './house-three.js';
import * as ops from './app/ops.js';
import { HOUSE_TEMPLATES } from './app/house-templates.js';
import { HOUSING_PLANS } from './app/housing-plans.js';
const entry = () => {
  const s = freshState();
  ops.setRoom(s, makeRoom('entry'));
  return s;
};

test('현관 유형과 타일·외부 문을 만들고 이전 배치와 JSON 왕복을 지원한다', () => {
  const s = entry();
  assert.equal(s.room.type, 'entry');
  assert.equal(s.room.floorColor, '#dce1dc');
  assert.equal(s.floorplan.entrances.length, 1);
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))), s);
  const legacy = freshState();
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(legacy))), legacy);
  ops.setEntrance(s, s.roomId, { flip: true });
  assert.equal(s.floorplan.entrances[0].widthSet, undefined);
  ops.setEntrance(s, s.roomId, { flip: false });
  const o = roomOpenings(spaces(s), s.floorplan, s.roomId).find((d) => d.exterior);
  assert.equal(o.roomId, OUTSIDE);
  assert.equal(o.inward, true);
});
test('2D·3D가 같은 현관 개구부를 사용하고 3D에는 현관문 모형을 만든다', () => {
  const s = entry(),
    link = exteriorLinks(spaces(s), s.floorplan)[0],
    layout = houseLayout(s);
  assert.equal(layout.openings.filter((o) => o.exterior).length, 1);
  const o = layout.openings.find((o) => o.exterior);
  assert.equal(o.width, link.width);
  assert.equal(o.z, link.opening.z);
  const walls = layout.walls.filter((w) => w.axis === 'z' && Math.abs(w.at - o.z) < 1e-9);
  assert.ok(
    walls.every((w) => w.end <= o.x - o.width / 2 + 1e-9 || w.start >= o.x + o.width / 2 - 1e-9),
  );
  const model = houseStructure(s);
  assert.ok(model.children.some((m) => m.userData.exteriorDoor));
});
test('위치·폭·방향·막기·삭제를 바꾸며 문 앞 가구 경고도 같다', () => {
  const s = entry();
  ops.setEntrance(s, s.roomId, { wall: 'back', width: 0.7, edge: 0.1, exact: true });
  const first = roomOpenings(spaces(s), s.floorplan, s.roomId).find((o) => o.exterior);
  assert.equal(first.width, 0.7);
  assert.equal(first.wall, 'back');
  const shoe = { ...makeItem('shoe_cabinet'), dims: [60, 100, 25], x: 0, z: -s.room.d / 2 + 0.125 };
  s.items.push(shoe);
  assert.ok(layoutWarnings(s).blockedDoors.has(shoe.id));
  ops.setEntrance(s, s.roomId, { flip: true });
  assert.equal(s.floorplan.entrances[0].widthSet, true);
  assert.equal(
    roomOpenings(spaces(s), s.floorplan, s.roomId).find((o) => o.exterior).inward,
    false,
  );
  ops.setDoor(s, s.roomId, OUTSIDE, { closed: true });
  assert.equal(roomOpenings(spaces(s), s.floorplan, s.roomId).filter((o) => o.exterior).length, 0);
  ops.setDoor(s, s.roomId, OUTSIDE, { closed: false });
  ops.removeEntrance(s, s.roomId);
  assert.equal(s.floorplan.entrances, undefined);
});
test('공유 벽·창·벽 끝·낮은 천장을 거절하고 실패한 조작은 상태를 보존한다', () => {
  const s = entry(),
    id = s.roomId;
  ops.removeEntrance(s, id);
  ops.addSpace(s, 'living', 'back');
  ops.switchSpace(s, id);
  let before = JSON.stringify(s);
  assert.throws(() => ops.setEntrance(s, id, { wall: 'back' }), /다른 공간/);
  assert.equal(JSON.stringify(s), before);
  ops.setEntrance(s, id, { wall: 'front' });
  before = JSON.stringify(s);
  assert.throws(() => ops.setEntrance(s, id, { edge: 1.4 }), /벽 끝/);
  assert.equal(JSON.stringify(s), before);
  assert.throws(() => ops.setRoom(s, { ...s.room, h: 1.8 }), /천장/);
  assert.equal(JSON.stringify(s), before);
  const w = ops.addWindow(s, 'left');
  before = JSON.stringify(s);
  assert.throws(() => ops.setEntrance(s, id, { wall: 'left' }), /창문/);
  assert.equal(JSON.stringify(s), before);
});
test('현관문을 덮는 방 이동·추가를 거절하고 회전·종류 변경·삭제에 함께 반영한다', () => {
  const s = entry(),
    id = s.roomId;
  ops.setEntrance(s, id, { wall: 'front', width: 0.8 });
  const beforeAdd = structuredClone(s);
  assert.throws(() => ops.addSpace(s, 'bedroom', 'front'), /현관문/);
  assert.deepEqual(s, beforeAdd);
  ops.addSpace(s, 'bedroom', 'back');
  const other = s.roomId;
  const before = JSON.stringify(s),
    at = s.floorplan.positions[id];
  assert.throws(
    () =>
      ops.moveSpace(
        s,
        other,
        at.x,
        at.z + (s.room.d + spaces(s).find((r) => r.roomId === id).room.d) / 2,
        { snap: false },
      ),
    /현관문/,
  );
  assert.equal(JSON.stringify(s), before);
  const single = entry();
  ops.setEntrance(single, single.roomId, { wall: 'front', offset: 0.1 });
  ops.rotateSpace(single);
  assert.equal(single.floorplan.entrances[0].wall, 'left');
  assert.equal(single.floorplan.entrances[0].offset, 0.1);
  ops.setRoom(single, ops.roomWithType(single.room, 'studio'));
  assert.equal(single.floorplan.entrances?.length || 0, 0);
  ops.switchSpace(s, id);
  ops.deleteSpace(s, id);
  assert.equal(s.floorplan.entrances, undefined);
});
test('잘못된 현관문 파일을 거절한다', () => {
  const s = entry();
  const reserved = structuredClone(s);
  reserved.roomId = OUTSIDE;
  assert.throws(() => validateState(reserved));
  for (const patch of [
    { wall: 'bad' },
    { width: 2 },
    { offset: 99 },
    { flip: 'yes' },
    { offset: 1 },
  ]) {
    const invalid = structuredClone(s);
    Object.assign(invalid.floorplan.entrances[0], patch);
    assert.throws(() => validateState(invalid));
  }
});
for (const t of HOUSE_TEMPLATES)
  test(`${t.area}㎡ 템플릿은 현관·외부 문·연결을 가지며 면적을 유지한다`, () => {
    const s = ops.buildHouseTemplate(t.id),
      list = spaces(s),
      e = list.find((r) => r.room.type === 'entry');
    assert.ok(e);
    assert.equal(exteriorLinks(list, s.floorplan).length, 1);
    assertExteriorDoors(list, s.floorplan);
    assert.ok(Math.abs(list.reduce((sum, r) => sum + r.room.w * r.room.d, 0) - t.area) < 1e-8);
    assert.ok(roomOpenings(list, s.floorplan, e.roomId).some((o) => !o.exterior));
  });
for (const p of HOUSING_PLANS)
  test(`${p.type} 공식 도면의 현관문을 원본 출입구 위치에서 가져온다`, () => {
    const s = ops.buildHousingPlan(p.id, []),
      e = spaces(s).find((r) => r.room.type === 'entry');
    assert.ok(e);
    const o = exteriorLinks(spaces(s), s.floorplan)[0].opening;
    const gap = p.structure.doors.find((d) => d.id === 'entry').gap;
    assert.ok(Math.abs(o.x - (gap.from[0] + gap.to[0]) / 200) < 0.0011);
    assert.equal(o.wall, 'back');
    assert.equal(s.items.length, p.type === '16A' ? 2 : 1);
  });
