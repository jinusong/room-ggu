import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStartPlan, walkColor, walkFinish } from './ops.js';
import { LH_PLANS, LH_SOURCE, pickById } from './start-plans.js';
import { validateState } from '../data.js';

// 행복주택 36형에 소파를 하나 놓고 시작한다. 지금 고른 공간과 꾸밀 공간이 다르게 한다.
function house() {
  const state = buildStartPlan(
    LH_PLANS.find((p) => p.id === 'lh-36'),
    {
      source: LH_SOURCE,
      furniture: [pickById('sofa')],
    },
  ).state;
  const rooms = [state, ...state.otherRooms];
  const living = rooms.find((r) => r.name === '거실');
  return { state, living };
}

test('1인칭 꾸미기는 서 있는 공간의 벽·바닥만 바꾸고 지금 고른 공간은 그대로 둔다', () => {
  const { state, living } = house();
  const chosen = state.roomId;
  const r = walkFinish(state, living.roomId, 'wallColor', '#C0CBBB');
  assert.equal(r.changed, true);
  assert.equal(r.name, '거실');
  assert.equal(r.state.roomId, chosen);
  const after = [r.state, ...r.state.otherRooms];
  assert.equal(after.find((x) => x.roomId === living.roomId).room.wallColor, '#c0cbbb');
  for (const x of after.filter((x) => x.roomId !== living.roomId))
    assert.equal(
      x.room.wallColor,
      [state, ...state.otherRooms].find((y) => y.roomId === x.roomId).room.wallColor,
    );
  assert.doesNotThrow(() => validateState(r.state));
  // 원래 상태는 건드리지 않는다.
  assert.notEqual(living.room.wallColor, '#c0cbbb');
  // 같은 색을 다시 고르면 바뀐 것이 없다고 알린다(실행 취소 기록을 남기지 않는다).
  assert.equal(walkFinish(r.state, living.roomId, 'wallColor', '#c0cbbb').changed, false);
  assert.throws(() => walkFinish(state, living.roomId, 'ceiling', '#ffffff'));
  assert.throws(() => walkFinish(state, living.roomId, 'floorColor', 'red'));
  assert.throws(() => walkFinish(state, 'nope', 'floorColor', '#93785c'));
});

test('1인칭 꾸미기는 바라본 가구 색을 그 공간에서 바꾼다', () => {
  const { state } = house();
  const owner = [state, ...state.otherRooms].find((r) => r.items.some((i) => i.type === 'sofa'));
  const sofa = owner.items.find((i) => i.type === 'sofa');
  const r = walkColor(state, owner.roomId, sofa.id, '#BC8065');
  assert.equal(r.changed, true);
  assert.equal(r.item.name, sofa.name);
  assert.equal(r.state.roomId, state.roomId);
  const after = [r.state, ...r.state.otherRooms]
    .find((x) => x.roomId === owner.roomId)
    .items.find((i) => i.id === sofa.id);
  assert.equal(after.color, '#bc8065');
  assert.deepEqual(after.dims, sofa.dims);
  assert.equal(walkColor(r.state, owner.roomId, sofa.id, '#bc8065').changed, false);
  assert.throws(() => walkColor(state, owner.roomId, 'nope', '#bc8065'));
  assert.throws(() => walkColor(state, owner.roomId, sofa.id, 'terracotta'));
});
