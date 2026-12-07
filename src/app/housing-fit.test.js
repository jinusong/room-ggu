import test from 'node:test';
import assert from 'node:assert/strict';
import { S12_DEFAULT_PLANS as plans } from './housing-plans.js';
import { placementIssue } from './housing-layout.js';
import { fitLink, readFitInputs, readFitLink, trialFurnitureFit } from './housing-fit.js';

const bed = (width, depth) => ({ type: 'bed', width, depth });
const desk = (width, depth) => ({ type: 'desk', width, depth });
const [small, large] = plans;

test('공유 주소는 가구 종류와 검증한 치수만 복원한다', () => {
  for (const notes of [[desk(80.5, 40)], [bed(150, 200), desk(140, 80)]]) {
    const url = new URL(fitLink(notes), 'https://room.example/');
    assert.deepEqual(readFitLink(url.hash), { notes });
    assert.equal(url.search, '?tool=furniture-fit');
  }
  for (const hash of ['#desk=0x5', '#bed=1x', '#bed=1x2&bed=3x4', '#bed=5x5&desk=1x2x3'])
    assert.ok(readFitLink(hash).error);
  assert.equal(readFitLink('#unrelated'), null);
});

test('한 가구만 입력하거나 소수점 치수를 입력할 수 있다', () => {
  assert.deepEqual(
    readFitInputs({ desk: { width: '140.5', depth: '80' }, bed: { width: ' ', depth: '' } }),
    { notes: [desk(140.5, 80)], errors: {} },
  );
});

test('빈 폼과 비어 있거나 범위를 벗어난 축을 구분한다', () => {
  assert.deepEqual(Object.keys(readFitInputs({}).errors), ['bed-width']);
  for (const invalid of ['', '0', '1500.1', '1.22', '1e2', '-10']) {
    assert.deepEqual(Object.keys(readFitInputs({ desk: { width: '10', depth: invalid } }).errors), [
      'desk-depth',
    ]);
  }
  assert.deepEqual(readFitInputs({ bed: { width: 1, depth: 1500 } }).notes, [bed(1, 1500)]);
});

test('16A에서 각자 놓을 수 있는 두 가구도 함께 놓인 예시와 구분한다', () => {
  const pair = [bed(150, 200), desk(140, 80)];
  const a = trialFurnitureFit(small, pair),
    b = trialFurnitureFit(large, pair);
  assert.deepEqual(
    a.soloItems.map((i) => i.type),
    ['bed', 'desk'],
  );
  assert.equal(a.items.length, 1);
  assert.equal(b.items.length, 2);
  assert.equal(a.soloItems[0].angle, 90);
});

test('작은 가구는 두 주택형에서 함께 놓이고 큰 가구는 각각 다르게 처리한다', () => {
  for (const plan of plans) {
    assert.equal(trialFurnitureFit(plan, [bed(100, 200), desk(120, 60)]).items.length, 2);
    assert.equal(trialFurnitureFit(plan, [bed(1500, 1500)]).items.length, 0);
    assert.equal(trialFurnitureFit(plan, [desk(90, 60)]).items.length, 1);
  }
  const result = trialFurnitureFit(small, [bed(200, 220), desk(180, 150)]);
  assert.deepEqual(
    result.soloItems.map((i) => i.type),
    ['desk'],
  );
  assert.equal(result.items[0].type, 'desk');
});

test('함께 그리는 가구는 경계와 고정 설비, 서로의 영역을 침범하지 않는다', () => {
  for (const plan of plans) {
    for (const width of [1, 89.5, 100, 150, 178, 220, 1500]) {
      for (const pair of [
        [bed(width, 200), desk(140, 80)],
        [desk(140, 80), bed(width, 200)],
      ]) {
        const trial = trialFurnitureFit(plan, pair);
        assert.deepEqual(trialFurnitureFit(plan, pair), trial);
        for (const single of trial.soloItems) assert.equal(placementIssue(plan, [], single), '');
        for (const item of trial.items) assert.equal(placementIssue(plan, trial.items, item), '');
      }
    }
  }
});

test('비교 범위를 벗어난 가구와 중복 가구·잘못된 치수는 거절한다', () => {
  for (const notes of [
    [bed(10, 10), bed(100, 100)],
    [bed(1, 1), desk(1, 1), bed(2, 2)],
    [{ type: 'chair', width: 30, depth: 40 }],
    [desk(-1, 80)],
    [bed(NaN, 80)],
  ])
    assert.throws(() => trialFurnitureFit(small, notes));
});

test('비교 화면이 찾은 배치는 3D 편집기로 옮겨도 문·통로 경고 없이 열린다', async () => {
  const { buildHousingPlan } = await import('./ops.js');
  const { layoutWarnings } = await import('../data.js');
  const { trialLayout } = await import('./housing-fit.js');
  // 도면 화면과 편집기가 같은 배치를 다르게 판정하던 회귀(발코니 문 위치·여는 방향, 주방 통로)를 막는다.
  for (const plan of plans)
    for (const [bw, bd, dw, dd] of [
      [100, 200, 120, 60],
      [110, 200, 100, 50],
      [120, 200, 160, 70],
      [150, 200, 140, 80],
      [90, 190, 80, 40],
    ]) {
      const trial = trialFurnitureFit(plan, [bed(bw, bd), desk(dw, dd)]);
      const items = trialLayout(plan, trial.items);
      assert.equal(items.length, trial.items.length);
      const w = layoutWarnings(buildHousingPlan(plan.id, items));
      assert.equal(
        w.blockedDoors.size + w.conflicts.size,
        0,
        `${plan.type} ${bw}/${bd}/${dw}/${dd}`,
      );
    }
});

test('다른 주택형의 가구를 같은 치수로 옮기고 자리가 없는 가구는 빼고 알린다', async () => {
  const { carryHousingItems } = await import('./housing-fit.js');
  const together = carryHousingItems(large, [], [bed(150, 200), desk(140, 80)]);
  assert.equal(together.items.length, 2);
  assert.equal(together.missed.length, 0);
  for (const i of together.items) assert.equal(placementIssue(large, together.items, i), '');
  const partial = carryHousingItems(small, [], [bed(150, 200), desk(140, 80)]);
  assert.equal(partial.items.length, 1);
  assert.equal(partial.missed.length, 1);
  const kept = carryHousingItems(
    small,
    [],
    [{ ...bed(100, 200), color: '#575c58', sources: ['준비 메모', '기본', '준비 메모'] }],
  );
  assert.equal(kept.items[0].color, '#575c58');
  assert.deepEqual(kept.items[0].sources, ['준비 메모', '기본', '준비 메모']);
});
