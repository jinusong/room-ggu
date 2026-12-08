import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStartPlan, switchSpace, placeFurnitureSet } from './ops.js';
import { spaces, layoutWarnings, validateState } from '../data.js';
import { connections } from '../floorplan.js';
import {
  LH_PLANS,
  ROOM_COUNT_PLANS,
  FURNITURE_OPTIONS,
  FURNITURE_GROUPS,
  LH_SOURCE,
  mirrorPlan,
  FURNITURE_SETS,
  HOME_OPTIONS,
  setPicks,
  pickById,
} from './start-plans.js';

const pick = (...ids) => ids.map((id) => FURNITURE_OPTIONS.find((o) => o.id === id));
const area = (plan) =>
  plan.rooms
    .filter((r) => r.name !== '발코니')
    .reduce((sum, r) => sum + (r.box.w * r.box.d) / 10000, 0);

test('LH 템플릿은 14~44형 일곱 가지이고 방 면적 합이 주택형 숫자에 가깝다', () => {
  assert.deepEqual(
    LH_PLANS.map((p) => p.size),
    [14, 16, 21, 26, 29, 36, 44],
  );
  // 벽 두께를 빼고 그린 실내 상자 합이라 전용면적과 정확히 같지 않다. 주택형 숫자의 ±15% 안이어야 한다.
  for (const p of LH_PLANS) assert.ok(Math.abs(area(p) - p.size) <= p.size * 0.15, p.id);
});

test('모든 시작 구조의 방 상자는 서로 겹치지 않고 문을 낼 방끼리 맞닿아 있다', () => {
  for (const p of [...LH_PLANS, ...ROOM_COUNT_PLANS]) {
    for (const [i, a] of p.rooms.entries())
      for (const b of p.rooms.slice(i + 1)) {
        const ox = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x);
        const oy = Math.min(a.box.y + a.box.d, b.box.y + b.box.d) - Math.max(a.box.y, b.box.y);
        assert.ok(ox <= 0 || oy <= 0, `${p.id}: ${a.id}와 ${b.id}가 겹쳐요`);
      }
    const { state } = buildStartPlan(p, { source: '테스트' });
    const open = connections(spaces(state), state.floorplan).filter((c) => !c.door?.closed);
    assert.ok(open.length >= p.links.length, `${p.id}: 문 ${p.links.length}개`);
  }
});

test('고른 가구는 맞는 방의 빈자리에 놓이고 겹치거나 문을 막지 않는다', () => {
  for (const p of [...LH_PLANS.slice(1), ...ROOM_COUNT_PLANS]) {
    const furniture = pick('bed-single', 'desk', 'chair', 'wardrobe', 'washer');
    const { state, unplaced } = buildStartPlan(p, { source: LH_SOURCE, furniture });
    assert.deepEqual(unplaced, [], p.id);
    const names = spaces(state).flatMap((r) => r.items.map((i) => i.name));
    for (const f of furniture) assert.ok(names.includes(f.name), `${p.id} ${f.name}`);
    for (const r of spaces(state)) {
      switchSpace(state, r.roomId);
      assert.equal(layoutWarnings(state).all.size, 0, `${p.id} ${r.name}`);
    }
  }
});

test('자리가 없는 가구는 겹쳐 놓지 않고 알린다', () => {
  const tiny = LH_PLANS[0];
  const many = pick('bed-queen', 'desk', 'wardrobe', 'dresser', 'shelf', 'sofa', 'fridge');
  const { state, unplaced } = buildStartPlan(tiny, { source: LH_SOURCE, furniture: many });
  assert.ok(unplaced.length > 0);
  for (const r of spaces(state)) {
    switchSpace(state, r.roomId);
    assert.equal(layoutWarnings(state).conflicts.size, 0);
  }
});

test('침대는 한 종류만 고르는 묶음이다', () => {
  for (const id of FURNITURE_GROUPS.bed)
    assert.equal(FURNITURE_OPTIONS.find((o) => o.id === id).type, 'bed');
});

test('좌우 반전은 방 상자·설비·창을 거울처럼 옮기고 다시 뒤집으면 원래대로다', () => {
  for (const p of LH_PLANS) {
    const m = mirrorPlan(p);
    const width = Math.max(...p.rooms.map((r) => r.box.x + r.box.w));
    for (const [i, r] of p.rooms.entries())
      assert.equal(m.rooms[i].box.x, width - r.box.x - r.box.w);
    assert.deepEqual(mirrorPlan(m).rooms, p.rooms);
    assert.doesNotThrow(() => buildStartPlan(m, { source: '테스트' }));
  }
});

const allItems = (state) =>
  spaces(state).flatMap((r) => r.items.map((i) => ({ ...i, room: r.name })));

test('세트는 맞는 방의 빈자리에 한 번에 놓이고 집 옵션 표시가 저장·복원된다', () => {
  const plan = LH_PLANS.find((p) => p.id === 'lh-36');
  const { state } = buildStartPlan(plan, { source: LH_SOURCE });
  const before = state.roomId;
  const ids = FURNITURE_SETS.map((s) => s.id);
  assert.deepEqual(ids, ['home', 'basic', 'work', 'decor']);
  const r = placeFurnitureSet(state, setPicks('home'));
  assert.equal(state.roomId, before, '고른 공간은 그대로다');
  assert.deepEqual(r.unplaced, []);
  const home = allItems(state).filter((i) => i.origin === 'home');
  assert.deepEqual(home.map((i) => i.name).sort(), ['냉장고', '렌지대', '붙박이장', '세탁기']);
  // 세탁기는 발코니, 냉장고·렌지대는 주방에 놓인다.
  assert.equal(home.find((i) => i.name === '세탁기').room, '발코니');
  assert.match(home.find((i) => i.name === '냉장고').room, /주방/);
  for (const r of spaces(state)) {
    const s = { ...state, ...r };
    assert.equal(layoutWarnings(s).all.size, 0, r.name + '에 겹침·문 막힘이 없다');
  }
  const back = validateState(JSON.parse(JSON.stringify(state)));
  assert.equal(allItems(back).filter((i) => i.origin === 'home').length, 4);
  // 가져갈 가구 세트에는 집 옵션 표시가 붙지 않는다.
  placeFurnitureSet(state, setPicks('basic'));
  assert.equal(allItems(state).filter((i) => i.origin === 'home').length, 4);
  assert.equal(allItems(state).length - home.length > 4, true);
});

test('세트에서 자리가 없는 가구는 줄이지 않고 빼고 알린다', () => {
  const plan = LH_PLANS.find((p) => p.id === 'lh-14');
  const { state } = buildStartPlan(plan, {
    source: LH_SOURCE,
    furniture: [pickById('bed-queen'), pickById('wardrobe'), pickById('desk'), pickById('sofa')],
  });
  const count = allItems(state).length;
  const r = placeFurnitureSet(state, setPicks('basic'));
  assert.ok(r.unplaced.length > 0);
  assert.equal(allItems(state).length, count + r.placed.length);
  for (const i of allItems(state)) {
    const p = pickById(
      ['bed-single', 'desk', 'chair', 'wardrobe'].find((id) => pickById(id).name === i.name) || '',
    );
    if (p) assert.deepEqual(i.dims, p.dims, i.name + ' 크기를 줄이지 않는다');
  }
});

test('시작 창의 집 옵션과 가져갈 냉장고·세탁기는 하나만 고른다', () => {
  assert.deepEqual(FURNITURE_GROUPS.fridge, ['fridge', 'opt-fridge']);
  assert.deepEqual(FURNITURE_GROUPS.washer, ['washer', 'opt-washer']);
  assert.ok(HOME_OPTIONS.every((o) => o.origin === 'home'));
  const plan = LH_PLANS.find((p) => p.id === 'lh-26');
  const { state } = buildStartPlan(plan, {
    source: LH_SOURCE,
    furniture: [pickById('opt-fridge'), pickById('bed-single')],
  });
  const items = allItems(state);
  assert.equal(items.find((i) => i.name === '냉장고').origin, 'home');
  assert.equal(items.find((i) => i.name === '싱글 침대').origin, undefined);
});

test('집 전체 스타일은 벽·바닥·고르는 가구만 칠하고 욕실·현관·발코니 바닥과 설비·집 옵션은 그대로 둔다', async () => {
  const { applyHouseStyle, styledItem } = await import('./ops.js');
  const { THEMES } = await import('./design.js');
  const plan = LH_PLANS.find((p) => p.id === 'lh-36');
  const { state } = buildStartPlan(plan, {
    source: LH_SOURCE,
    furniture: [pickById('bed-single'), pickById('desk'), pickById('sofa'), pickById('opt-fridge')],
  });
  const before = structuredClone(state);
  const { state: out, count } = applyHouseStyle(state, 'nordic');
  const t = THEMES.nordic;
  assert.deepEqual(state, before, '입력 상태는 바꾸지 않는다');
  assert.equal(out.view, state.view);
  assert.equal(out.scope, state.scope);
  assert.ok(count.walls > 0 && count.floors > 0 && count.items > 0);
  for (const r of spaces(out)) {
    assert.equal(r.room.wallColor, t.wall, r.name);
    const keep = r.room.type === 'bathroom' || r.room.type === 'entry' || /발코니/.test(r.name);
    const was = spaces(before).find((b) => b.roomId === r.roomId);
    assert.equal(r.room.floorColor, keep ? was.room.floorColor : t.floor, r.name);
    for (const i of r.items) {
      const old = was.items.find((x) => x.id === i.id);
      if (styledItem(i)) assert.ok(t.colors.includes(i.color), i.name);
      else assert.equal(i.color, old.color, i.name + ' 색 그대로');
      assert.deepEqual([i.x, i.z, i.dims, i.angle], [old.x, old.z, old.dims, old.angle]);
    }
  }
  const fridge = allItems(out).find((i) => i.origin === 'home');
  assert.equal(styledItem(fridge), false);
  assert.ok(allItems(out).some((i) => i.name === '변기' && !styledItem(i)));
  // 같은 스타일을 다시 적용하면 바뀌는 것이 없다.
  const again = applyHouseStyle(out, 'nordic').count;
  assert.deepEqual(again, { walls: 0, floors: 0, items: 0 });
  assert.throws(() => applyHouseStyle(out, 'nope'), /스타일/);
});
