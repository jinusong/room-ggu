import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, makeItem } from '../data.js';
import { planTurn } from './planner.js';
import { planFromModel } from './interpret.js';

// 놓지 않은 초안을 버리자는 말은 되돌리기가 아니다. 되돌리기는 이미 놓은 가구를 없앤다.
const model = (action) =>
  JSON.stringify({
    intent: 'action',
    action,
    furniture: 'none',
    room_type: 'none',
    space: 'none',
    seats: null,
    size: 'unknown',
    depth: 'unknown',
    height: 'unknown',
    color: 'none',
    wall: 'none',
    floor: 'none',
    ui: 'none',
    reply: '',
  });

test('초안이 떠 있을 때 취소하자는 말은 초안을 버리고 되돌리기는 그대로 둔다', () => {
  const s = freshState(),
    draft = makeItem('desk'),
    ctx = () => ({ state: s, target: { type: 'draft' }, draft });
  for (const t of ['초안 취소해줘', '취소', '이거 취소', '책상 안 놓을래', '초안 지워줘']) {
    assert.equal(planTurn(t, ctx()).action, 'discard-draft', t);
    assert.equal(planFromModel(model('undo'), t, ctx()).action, 'discard-draft', t);
  }
  assert.equal(planTurn('되돌려줘', ctx()).action, 'undo');
  // 다른 가구를 말했으면 초안 취소가 아니다.
  assert.notEqual(planTurn('의자 안 놓을래', ctx()).action, 'discard-draft');
  // 초안이 없으면 취소로 읽지 않는다.
  assert.notEqual(planTurn('취소', { state: s, target: { type: 'room' } }).action, 'discard-draft');
});

test('벽과 바닥 색만 바꾸면 답에서 크기 대신 바꾼 마감을 말한다', async () => {
  const { consultRoom } = await import('../room-consult.js');
  const room = freshState().room;
  assert.equal(
    consultRoom('벽은 세이지, 바닥은 월넛', room).reply,
    '벽은 세이지, 바닥은 월넛으로 바꿨어요.',
  );
  assert.match(consultRoom('거실 가로 5m 세로 4m, 벽은 블루', room).reply, /가로 5m/);
});
