import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStartPlan } from './ops.js';
import { LH_PLANS, pickById } from './start-plans.js';
import { walkWorld } from './walk.js';
import { passagePlan, passageFit, matchPassage, clearArea, marginText } from './passages.js';

function plan(width, profile = {}) {
  const { state } = buildStartPlan(
    LH_PLANS.find((p) => p.size === 16),
    { furniture: [pickById('bed-super'), { ...pickById('desk'), dims: [width, 74, 90] }] },
  );
  return passagePlan(walkWorld(state), state.roomId, { ...state.avatar, ...profile });
}

test('16형에서 200·190·160cm 책상을 놓은 결과와 부족한 폭을 계산한다', () => {
  const [tight, side, front] = [200, 190, 160].map((w) => plan(w));
  assert.deepEqual(
    [tight, side, front].map((p) => [p.gaps[0].cm, p.gaps[0].kind]),
    [
      [25, 'blocked'],
      [35, 'side'],
      [65, 'front'],
    ],
  );
  assert.equal(marginText(35, 44), '9cm 부족');
  assert.equal(marginText(35, 26), '9cm 여유');
  assert.equal(marginText(26, 26), '여유 없음');
  assert.equal(side.area, 5.78);
  assert.equal(front.area, 6.05);
  assert.equal(matchPassage(front, side, front.gaps[0]).cm, 35);
});

test('같은 폭이라도 직접 입력한 몸통과 어깨 치수에 따라 결과가 바뀐다', () => {
  const { body, gaps } = plan(190, { shoulderCm: 50, depthCm: 35.1 });
  assert.equal(gaps[0].kind, 'blocked');
  assert.equal(passageFit(35.1, body).kind, 'side');
  assert.equal(passageFit(49.99, body).kind, 'side');
  assert.equal(passageFit(50, body).kind, 'front');
});

test('바닥 면적은 가구가 겹쳐도 한 번만 빼고 방 바깥과 얇은 러그를 제외한다', () => {
  const room = { x0: 0, x1: 2, z0: 0, z1: 2 };
  const a = { x0: -1, x1: 1, z0: -1, z1: 1, h: 1 };
  assert.equal(clearArea(room, []), 4);
  assert.equal(clearArea(room, [a, a, { ...room, h: 0.19 }]), 3);
  assert.equal(clearArea(room, [a, { x0: 0.5, x1: 3, z0: 0, z1: 1, h: 1 }]), 2);
});

test('A·B에서 동명이 여러 개이거나 한쪽 가구가 사라졌으면 임의로 짝짓지 않는다', () => {
  const a = plan(190),
    b = plan(160);
  const g = b.gaps[0];
  b.items.push({ ...g.a, id: 'same-name' });
  assert.equal(matchPassage(b, a, g), null);
  assert.equal(matchPassage(b, b, g), g);
  b.items.pop();
  a.items.splice(0, 1);
  assert.equal(matchPassage(b, a, g), null);
});
