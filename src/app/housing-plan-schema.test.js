import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSING_PLANS, studioLink } from './housing-plans.js';
import {
  validateHousingPlan,
  housingPlanCatalog,
  housingStorageKey,
  mirrorHousingStructure,
  planSourceLabel,
} from './housing-plan-schema.js';
import { housingRoom, placementIssue } from './housing-layout.js';

test('과천의 기존 배치 좌표와 저장 키를 보존한다', () => {
  const [small, large] = HOUSING_PLANS;
  assert.deepEqual(housingRoom(small).room, { w: 3.38, d: 2.865, h: Infinity });
  assert.deepEqual(housingRoom(small).origin, { x: 181, y: 420.75 });
  assert.deepEqual(housingRoom(large).room, { w: 3.78, d: 4.465, h: Infinity });
  assert.deepEqual(housingRoom(large).origin, { x: 201, y: 550.75 });
  for (const p of HOUSING_PLANS)
    assert.equal(housingStorageKey(p), 'room-ggu-housing-s12-v1-' + p.type);
});

test('다른 단지·반전형은 같은 16A라도 저장 공간과 링크를 구분한다', () => {
  const base = HOUSING_PLANS[0],
    other = {
      ...base,
      id: 'another:16A:default',
      complexId: 'another',
      noticeId: 'another',
      noticeUrl: base.noticeUrl.replace(base.noticeId, 'another'),
      storageKey: undefined,
    };
  const reverse = { ...other, id: 'another:16A:mirror', variant: 'mirror' };
  assert.notEqual(housingStorageKey(base), housingStorageKey(other));
  assert.notEqual(housingStorageKey(other), housingStorageKey(reverse));
  assert.match(studioLink(reverse), /notice=another&type=16A&variant=mirror/);
  assert.throws(
    () => housingPlanCatalog([base, { ...other, storageKey: base.storageKey }]),
    /저장 키/,
  );
  const demo = { ...other, sourceKind: 'template', noticeId: null, drawing: null, noticeUrl: null };
  assert.equal(planSourceLabel(demo), '유형 체험 템플릿');
  assert.throws(() => studioLink(demo), /공식 공고/);
  assert.throws(() => validateHousingPlan({ ...demo, noticeId: base.noticeId }), /체험 템플릿/);
});

test('고정 설비의 충돌 계산은 특정 주방 위치나 종류에 의존하지 않는다', () => {
  const p = structuredClone(HOUSING_PLANS[0]),
    b = p.structure.placement;
  p.structure.fixed.push({
    id: 'column',
    name: '기둥',
    material: 'cabinet',
    collision: true,
    box: { x: b.x + b.w / 2 - 10, y: b.y + b.d / 2 - 10, w: 20, d: 20 },
  });
  validateHousingPlan(p);
  assert.match(
    placementIssue(p, [], { id: 'test', type: 'desk', dims: [10, 70, 10], x: 0, z: 0, angle: 0 }),
    /기둥/,
  );
});

test('반전은 배치 경계·설비·문·창에 함께 적용하고 원본은 수정하지 않는다', () => {
  const p = HOUSING_PLANS[0],
    before = structuredClone(p.structure),
    m = mirrorHousingStructure(p.structure, p.width);
  validateHousingPlan({ ...p, structure: m });
  assert.deepEqual(p.structure, before);
  assert.equal(m.placement.x, p.width - before.placement.x - before.placement.w);
  assert.equal(m.doors[0].arc.sweep, 1 - before.doors[0].arc.sweep);
  assert.equal(m.windows[0].x, p.width - before.windows[0].x - before.windows[0].w);
  const twice = mirrorHousingStructure(m, p.width);
  assert(Math.abs(twice.labels[0].x - before.labels[0].x) < 1e-9);
  assert.deepEqual(twice.placement, before.placement);
});

test('범위·잘못된 좌표·집 밖의 배치 영역은 등록할 수 없다', () => {
  const base = HOUSING_PLANS[0];
  assert.throws(() => validateHousingPlan({ ...base, width: NaN }), /치수/);
  assert.throws(() => validateHousingPlan({ ...base, noticeId: 'wrong-notice' }), /공고 번호/);
  const invalid = structuredClone(base);
  invalid.structure.fixed[0].box.w = -5;
  assert.throws(() => validateHousingPlan(invalid), /크기/);
  const split = structuredClone(base),
    zone = split.structure.placement;
  split.structure.walls.push([
    [zone.x, zone.y + zone.d / 2],
    [zone.x + zone.w, zone.y + zone.d / 2],
  ]);
  assert.throws(() => validateHousingPlan(split), /벽이 주 배치/);
  const notch = structuredClone(base);
  notch.width = 12;
  notch.depth = 12;
  notch.structure.outline = [
    [0, 0],
    [12, 0],
    [12, 12],
    [8, 12],
    [8, 4],
    [4, 4],
    [4, 12],
    [0, 12],
  ];
  notch.structure.placement = { x: 1, y: 1, w: 10, d: 10 };
  assert.throws(() => validateHousingPlan(notch), /집 바깥/);
});
