import { makeItem, footprint, overlaps, clampItem } from '../data.js';
import { TYPES } from '../catalog.js';
import { findFreeSpot, MAX_ITEMS, sanitizeItem } from './ops.js';
import { FURNITURE, planGeometry } from './housing-plans.js';

// 배치 연산은 기존 편집기와 같은 m 좌표·cm 치수를 쓴다. 원점은 거실/침실 안쪽의 중심이다.
export function housingRoom(plan) {
  const { living, kitchen, builtIn, passage } = planGeometry(plan);
  const origin = { x: living.x + living.w / 2, y: living.y + living.d / 2 };
  const obstacles = [
    [kitchen, '주방 설비'],
    [builtIn, '붙박이 가구'],
    [passage, '발코니 출입구'],
  ]
    .filter(([box]) => box)
    .map(([box, name]) => ({
      type: 'cabinet',
      name,
      angle: 0,
      dims: [box.w, 100, box.d],
      x: (box.x + box.w / 2 - origin.x) / 100,
      z: (box.y + box.d / 2 - origin.y) / 100,
    }));
  return { origin, obstacles, room: { w: living.w / 100, d: living.d / 100, h: Infinity } };
}

// 화면의 가로축은 집의 z축이다. 가구 옆면과 마주 보는 첫 경계까지 cm로 잰다.
export function horizontalClearances(plan, items, item) {
  const { room, obstacles } = housingRoom(plan);
  const { w, d } = footprint(item);
  const left = item.z - d / 2;
  const right = item.z + d / 2;
  let before = { from: -room.d / 2, to: left, cross: item.x };
  let after = { from: right, to: room.d / 2, cross: item.x };
  for (const other of [...obstacles, ...items]) {
    if (other.id && other.id === item.id) continue;
    const size = footprint(other);
    const low = Math.max(item.x - w / 2, other.x - size.w / 2);
    const high = Math.min(item.x + w / 2, other.x + size.w / 2);
    if (high - low < 0.001) continue;
    const start = other.z - size.d / 2;
    const end = other.z + size.d / 2;
    const cross = (low + high) / 2;
    if (end <= left + 0.005 && end > before.from) before = { from: end, to: left, cross };
    if (start >= right - 0.005 && start < after.to) after = { from: right, to: start, cross };
  }
  return [before, after].map((line) => ({
    ...line,
    cm: Math.max(0, Math.round((line.to - line.from) * 100)),
  }));
}

export function placementIssue(plan, items, item) {
  const { room, obstacles } = housingRoom(plan);
  const f = footprint(item);
  if (
    Math.abs(item.x) + f.w / 2 > room.w / 2 + 0.001 ||
    Math.abs(item.z) + f.d / 2 > room.d / 2 + 0.001
  )
    return '거실·침실 안쪽에 놓아 주세요.';
  const fixed = obstacles.find((other) => overlaps(other, item));
  if (fixed) return fixed.name + ' 자리를 비워 주세요.';
  if (items.some((other) => other.id !== item.id && overlaps(other, item)))
    return '다른 가구와 겹쳐요.';
  return '';
}

// 직각 가구의 가능한 중심은 방 경계 또는 장애물 변에 닿는 지점 사이에 있다.
// 현재 위치에서 가장 적게 이동해 회전할 자리를 찾고, 격자 탐색이 놓친 좁은 자리도 확인한다.
export function nearestHousingSpot(plan, items, proposed) {
  const { room, obstacles } = housingRoom(plan);
  const preferred = { ...proposed };
  if (clampItem(preferred, room)) return null;
  const f = footprint(preferred);
  const xs = new Set([preferred.x]),
    zs = new Set([preferred.z]);
  for (const box of [...obstacles, ...items.filter((other) => other.id !== proposed.id)]) {
    const other = footprint(box);
    xs.add(box.x - (other.w + f.w) / 2).add(box.x + (other.w + f.w) / 2);
    zs.add(box.z - (other.d + f.d) / 2).add(box.z + (other.d + f.d) / 2);
  }
  let best = null,
    bestDistance = Infinity;
  for (const x of xs)
    for (const z of zs) {
      const distance = (x - proposed.x) ** 2 + (z - proposed.z) ** 2;
      if (distance >= bestDistance) continue;
      const candidate = { ...preferred, x, z };
      if (!placementIssue(plan, items, candidate)) {
        best = candidate;
        bestDistance = distance;
        if (distance === 0) return best;
      }
    }
  return best;
}

export function addHousingItem(plan, items, type, width, depth) {
  if (!FURNITURE.includes(type)) throw Error('가구를 다시 골라 주세요.');
  if (items.length >= MAX_ITEMS) throw Error('가구는 100개까지 놓을 수 있어요.');
  const starter = makeItem(type);
  const item = sanitizeItem({
    ...starter,
    name: TYPES[type].name,
    dims: [width, starter.dims[1], depth],
    sources: ['배치 입력값', starter.sources[1], '배치 입력값'],
  });
  const { room, obstacles } = housingRoom(plan);
  const state = { room, items: [...items, ...obstacles] };
  for (const angle of [0, 90]) {
    const spot = findFreeSpot(state, { ...item, angle });
    const next = { ...item, x: spot.x, z: spot.z, angle: spot.angle };
    if (spot.free && !placementIssue(plan, items, next)) return next;
  }
  for (const angle of [0, 90]) {
    const fit = nearestHousingSpot(plan, items, { ...item, angle });
    if (fit) return fit;
  }
  throw Error('이 치수로 놓을 빈자리를 찾지 못했어요. 가구 위치나 치수를 바꿔 보세요.');
}

export function restoreHousingItems(plan, raw) {
  if (raw === null) return [];
  const saved = JSON.parse(raw);
  if (!Array.isArray(saved) || saved.length > MAX_ITEMS) throw Error('배치 형식 오류');
  const items = [];
  for (const entry of saved) {
    if (
      !entry ||
      !FURNITURE.includes(entry.type) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      !Number.isFinite(entry.x) ||
      !Number.isFinite(entry.z) ||
      ![0, 90, 180, 270].includes(entry.angle)
    )
      throw Error('가구 형식 오류');
    const item = sanitizeItem(entry);
    if (items.some((other) => other.id === item.id) || placementIssue(plan, items, item))
      throw Error('배치 위치 오류');
    items.push(item);
  }
  return items;
}
