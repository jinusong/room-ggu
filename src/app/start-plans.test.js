import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStartPlan, switchSpace } from './ops.js';
import { spaces, layoutWarnings } from '../data.js';
import { connections } from '../floorplan.js';
import {
  LH_PLANS,
  ROOM_COUNT_PLANS,
  FURNITURE_OPTIONS,
  FURNITURE_GROUPS,
  LH_SOURCE,
  mirrorPlan,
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
