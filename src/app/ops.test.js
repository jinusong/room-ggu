import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exampleState,
  freshState,
  makeItem,
  layoutWarnings,
  addRoom,
  spaces,
  doorZones,
  validateState,
} from '../data.js';
import * as ops from './ops.js';

test('방 치수·유형·크기 초안을 검증하고 사용자 치수를 보존한다', () => {
  const s = freshState();
  const r = ops.roomWithDims(s.room, { w: 5.25 });
  assert.equal(r.w, 5.25);
  assert.throws(() => ops.roomWithDims(s.room, { w: 20 }));
  const t = ops.roomWithType(r, 'bedroom');
  assert.equal(t.w, 5.25);
  assert.equal(t.d, 3.5);
  const rows = ops.setRoom(s, ops.roomWithPreset(t, 2));
  assert.deepEqual(
    rows.map((x) => x.label),
    ['공간 유형', '가로', '천장'],
  );
  assert.throws(() => ops.roomWithFinish(s.room, 'wallColor', 'red'));
});
test('가구와 아바타의 소수 각도는 저장 복원과 이름 편집을 지나도 같다', () => {
  const s = freshState();
  const desk = { ...makeItem('desk'), angle: 17.35 };
  s.items = [desk];
  s.avatar.angle = 28.75 + 0.01;
  const loaded = validateState(JSON.parse(JSON.stringify(s)));
  assert.equal(loaded.items[0].angle, 17.35);
  assert.equal(loaded.avatar.angle, s.avatar.angle);
  ops.updateItem(loaded, desk.id, { ...loaded.items[0], name: '창가 책상' });
  assert.equal(loaded.items[0].angle, 17.35);
  assert.equal(ops.sanitizeItem({ ...desk, angle: -360 }).angle, 0);
  assert.equal(ops.sanitizeItem({ ...desk, angle: -42.5 }).angle, 317.5);
});

test('가구를 빈자리에 놓고 회전·복제·삭제를 기록한다', () => {
  const s = exampleState();
  const { item, free } = ops.placeItem(s, makeItem('desk'));
  assert.equal(free, true);
  assert.equal(layoutWarnings(s).conflicts.has(item.id), false);
  assert.ok([0, 90, 180, 270].includes(item.angle), '벽에 붙이면 방 안쪽을 본다');
  const before = item.angle;
  assert.deepEqual(ops.rotateItem(s, item.id)[0], {
    label: '회전',
    from: `${before}°`,
    to: `${(before + 90) % 360}°`,
  });
  const copy = ops.duplicateItem(s, item.id).item;
  assert.match(copy.name, /복사$/);
  ops.removeItem(s, copy.id);
  assert.equal(s.items.length, 5);
});
test('겹친 가구를 빈자리로 옮기고 방보다 큰 가구는 남긴다', () => {
  const s = freshState();
  s.items = [makeItem('sofa'), makeItem('desk'), { ...makeItem('wardrobe'), dims: [600, 200, 60] }];
  const r = ops.relocateConflicts(s);
  assert.equal(r.moved, 2);
  assert.equal(r.remaining, 1);
  assert.equal(layoutWarnings(s).oversized.size, 1);
});
test('가구 치수 범위·색상을 검증하고 변경 내역을 만든다', () => {
  const s = exampleState();
  const a = s.items[1];
  const rows = ops.updateItem(s, a.id, { ...a, dims: [130, 74, 60], color: '#3f4d63' });
  assert.deepEqual(
    rows.map((x) => x.label),
    ['가로', '색상'],
  );
  assert.throws(() => ops.updateItem(s, a.id, { ...a, dims: [0, 74, 60] }));
  assert.equal(ops.fitStatus(s, { ...a, dims: [900, 74, 60] }), 'oversize');
});
test('공간 삭제는 이웃 공간으로 이동하고 마지막 공간은 지킨다', () => {
  const s = freshState();
  const first = s.roomId;
  assert.throws(() => ops.deleteSpace(s));
  addRoom(s, 'living');
  addRoom(s, 'office');
  ops.deleteSpace(s);
  assert.equal(s.room.type, 'living');
  assert.equal(spaces(s).length, 2);
  ops.switchSpace(s, first);
  assert.equal(s.roomId, first);
});

test('문 앞을 막은 가구는 경고하고 자동 정리·새 가구 배치에서 통로를 비운다', () => {
  const s = freshState(),
    first = s.roomId;
  ops.addSpace(s, 'bedroom', 'right');
  ops.switchSpace(s, first);
  const zone = doorZones(s)[0];
  assert.ok(zone);
  const item = { ...makeItem('desk'), x: zone.x, z: zone.z, dims: [60, 74, 50] };
  s.items.push(item);
  assert.equal(layoutWarnings(s).blockedDoors.has(item.id), true);
  assert.equal(ops.relocateConflicts(s).remaining, 0);
  ops.placeItem(s, makeItem('cabinet'));
  assert.equal(layoutWarnings(s).blockedDoors.size, 0);
});

test('문짝이 도는 범위 밖의 가구는 문 앞을 막는다고 하지 않는다', () => {
  const s = freshState(),
    first = s.roomId;
  ops.addSpace(s, 'bedroom', 'right');
  ops.switchSpace(s, first);
  const zone = doorZones(s)[0],
    wall = s.room.w / 2,
    depth = zone.dims[0] / 100;
  assert.ok(depth <= 0.86, '문짝 폭 + 5cm');
  // 문 바로 옆 벽에 붙인 의자(48 × 50cm). 예전에는 문 양옆 20cm까지 막는다고 했다.
  const near = { ...makeItem('chair'), x: wall - 0.3, z: zone.z + zone.dims[2] / 200 + 0.26 };
  s.items.push(near);
  assert.equal(layoutWarnings(s).blockedDoors.has(near.id), false);
  // 문짝이 도는 자리에 들어오면 막는다.
  near.z = zone.z;
  assert.equal(layoutWarnings(s).blockedDoors.has(near.id), true);
  // 벽에서 문짝 폭보다 멀면 막지 않는다. 예전에는 90cm 안쪽을 모두 막는다고 했다.
  near.x = wall - depth - 0.26;
  assert.equal(layoutWarnings(s).blockedDoors.has(near.id), false);
});

test('책상이나 식탁 밑에 넣은 의자는 겹친 가구로 보지 않는다', () => {
  const s = freshState(),
    desk = { ...makeItem('desk'), x: 0, z: -1 },
    chair = { ...makeItem('office_chair'), x: 0, z: -0.85 },
    stool = { ...makeItem('stool'), x: 0.2, z: -0.85 },
    bed = { ...makeItem('bed'), x: 1.5, z: 0.5 },
    side = { ...makeItem('chair'), x: 1.2, z: 0.5 };
  s.items.push(desk);
  assert.equal(ops.fitStatus(s, { ...makeItem('chair'), x: 0, z: -0.9 }), 'fits');
  s.items.push(chair);
  assert.equal(layoutWarnings(s).conflicts.size, 0);
  // 의자끼리, 의자와 침대가 겹친 것은 그대로 알린다.
  s.items.push(stool, bed, side);
  const c = layoutWarnings(s).conflicts;
  assert.ok(c.has(chair.id) && c.has(stool.id));
  assert.ok(c.has(bed.id) && c.has(side.id));
  assert.equal(c.has(desk.id), false);
});
