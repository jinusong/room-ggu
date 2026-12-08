import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES } from '../catalog.js';
import {
  HOTBAR,
  SLOT_COUNT,
  addRecent,
  copyPick,
  defaultPreset,
  findTypes,
  loadRecent,
  saveRecent,
  slotPick,
  typePick,
} from './walk-picks.js';
import { buildStartPlan, walkPlacement } from './ops.js';
import { LH_PLANS, LH_SOURCE } from './start-plans.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('가구 찾기는 카탈로그 전체를 이름·용도·분류로 찾는다', () => {
  assert.equal(findTypes().length, Object.keys(TYPES).length);
  assert.ok(findTypes('침대').includes('bed'));
  assert.ok(findTypes('슈퍼싱글').includes('bed'), '규격 이름으로도 찾는다');
  // 분류를 가리키는 말은 이름에 맞는 가구 뒤에 그 분류를 붙인다.
  assert.deepEqual(findTypes('고양이').slice(0, 2), ['litter_box', 'cat_tower']);
  assert.ok(findTypes('', 'pet').every((k) => TYPES[k].category === 'pet'));
  assert.deepEqual(findTypes('없는가구이름'), []);
});

test('고른 규격은 유형 이름과 그 치수·출처로 든다', () => {
  const i = TYPES.bed.presets.findIndex((p) => p.label === '슈퍼싱글');
  const p = typePick('bed', i);
  assert.equal(p.name, '침대');
  assert.equal(p.label, '슈퍼싱글');
  assert.deepEqual(p.dims, TYPES.bed.presets[i].dims);
  assert.deepEqual(p.sources, Array(3).fill('사용자 선택(슈퍼싱글)'));
  // 기본 규격은 유형 기본 크기와 같은 것
  assert.deepEqual(TYPES.desk.presets[defaultPreset('desk')].dims, TYPES.desk.dims);
  assert.equal(typePick('bed', 99), null);
});

test('아래 칸 1~6은 기본 가구, 7~9는 최근에 고른 가구이고 같은 규격은 하나만 남긴다', () => {
  assert.equal(SLOT_COUNT, 9);
  assert.equal(slotPick(0).id, HOTBAR[0]);
  assert.equal(slotPick(6), null);
  let recent = [];
  for (const t of ['sofa', 'bed', 'plant', 'bed']) recent = addRecent(recent, typePick(t));
  assert.deepEqual(
    recent.map((p) => p.type),
    ['bed', 'plant', 'sofa'],
  );
  recent = addRecent(recent, typePick('desk'));
  assert.deepEqual(
    recent.map((p) => p.type),
    ['desk', 'bed', 'plant'],
  );
  assert.equal(slotPick(6, recent).type, 'desk');
  // 하나 더 들기는 칸에 넣지 않는다.
  assert.equal(addRecent(recent, copyPick({ id: 'a', type: 'chair', dims: [1, 1, 1] })), recent);
});

test('최근 고른 가구는 저장했다가 다시 읽고 모르는 값은 버린다', () => {
  const s = memory();
  saveRecent([typePick('bed', 0), typePick('plant')], s);
  assert.deepEqual(
    loadRecent(s).map((p) => p.key),
    [typePick('bed', 0).key, typePick('plant').key],
  );
  s.setItem(
    'room-ggu-walk-recent',
    JSON.stringify([
      { type: 'nope', label: 'x' },
      { type: 'bed', label: '없는 규격' },
    ]),
  );
  assert.deepEqual(loadRecent(s), []);
  s.setItem('room-ggu-walk-recent', '{망가진');
  assert.deepEqual(loadRecent(s), []);
});

test('하나 더 들기는 원래 가구의 종류·크기·색·출처로 새 가구를 놓는다', () => {
  const state = buildStartPlan(
    LH_PLANS.find((p) => p.id === 'lh-36'),
    { source: LH_SOURCE },
  ).state;
  const room = [state, ...state.otherRooms].find((r) => r.name === '거실');
  const src = {
    id: 'x1',
    type: 'chair',
    name: '내 의자',
    dims: [52, 88, 50],
    color: '#334455',
    sources: ['사용자 입력', '사용자 입력', '사용자 입력'],
    origin: 'home',
  };
  const pick = copyPick(src);
  assert.equal(pick.copy, true);
  const r = walkPlacement(state, { to: room.roomId, x: 0, z: 0, pick });
  assert.equal(r.status, 'fits');
  const placed = [r.state, ...r.state.otherRooms]
    .flatMap((x) => x.items)
    .find((i) => i.id === r.item.id);
  assert.equal(placed.name, '내 의자');
  assert.deepEqual(placed.dims, [52, 88, 50]);
  assert.equal(placed.color, '#334455');
  assert.deepEqual(placed.sources, src.sources);
  assert.equal(placed.origin, undefined, '집 옵션 표시는 옮기지 않는다');
});
