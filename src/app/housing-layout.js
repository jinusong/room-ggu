import { makeItem, footprint, overlaps, clampItem, COLORS } from '../data.js';
import { TYPES } from '../catalog.js';
import { findFreeSpot, MAX_ITEMS, sanitizeItem } from './ops.js';
import { FURNITURE, planGeometry } from './housing-plans.js';

// 배치 연산은 기존 편집기와 같은 m 좌표·cm 치수를 쓴다. 원점은 거실/침실 안쪽의 중심이다.
export function housingRoom(plan) {
  const { living, obstacles: fixed } = planGeometry(plan);
  const origin = { x: living.x + living.w / 2, y: living.y + living.d / 2 };
  const passages = new Set(plan.structure.clearances);
  const obstacles = fixed.map((v) => ({ box: v.box, name: v.name, passage: passages.has(v) }));
  return {
    origin,
    obstacles: obstacles.map(({ box, name, passage }) => ({
      type: 'cabinet',
      name,
      passage,
      angle: 0,
      dims: [box.w, 100, box.d],
      x: (box.x + box.w / 2 - origin.x) / 100,
      z: (box.y + box.d / 2 - origin.y) / 100,
    })),
    room: { w: living.w / 100, d: living.d / 100, h: Infinity },
  };
}

// 출입구·통로 여유를 막은 가구. 저장본을 불러올 때는 막고 있어도 지우지 않고 이 목록으로 알린다.
export function blockedPassages(plan, items) {
  const passages = housingRoom(plan).obstacles.filter((o) => o.passage);
  return items.flatMap((item) => {
    const hit = passages.find((o) => overlaps(o, item));
    return hit ? [{ item, name: hit.name }] : [];
  });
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

export function placementIssue(plan, items, item, { passages = true } = {}) {
  const { room, obstacles: all } = housingRoom(plan);
  const obstacles = passages ? all : all.filter((o) => !o.passage);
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
  // 같은 종류를 이미 놓았을 때도 무엇을 못 놓았는지 알 수 있게 이름과 치수를 밝힌다.
  throw Error(
    `${TYPES[type].name} ${width} × ${depth} cm를 놓을 빈자리를 찾지 못했어요. 놓인 가구를 옮기거나 치수를 바꿔 보세요.`,
  );
}

// 한 주택형의 배치를 주소 뒤(#)에 담는다. 가구마다 종류=가로x깊이@x,z,각도,색 번호. 위치는 m, 치수는 cm다.
// 서버에 보내지 않고, 받은 쪽은 restoreHousingItems로 같은 검증을 거친다.
export function layoutHash(items) {
  // @와 쉼표는 주소의 # 뒤에 그대로 쓸 수 있어 사람이 읽을 수 있는 형태로 둔다.
  const parts = items.map((i) => {
    const color = COLORS.indexOf(i.color);
    const place = [i.x, i.z].map((n) => Math.round(n * 1000) / 1000).join(',');
    return `${i.type}=${i.dims[0]}x${i.dims[2]}@${place},${i.angle}${color >= 0 ? ',c' + color : ''}`;
  });
  return '#' + ['v=1', ...parts].join('&');
}

export function readLayoutHash(plan, hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (params.get('v') !== '1') return null;
  const items = [];
  let n = 0;
  for (const [type, value] of params) {
    if (type === 'v') continue;
    const m =
      /^(\d+(?:\.\d)?)x(\d+(?:\.\d)?)@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+)(?:,c(\d))?$/.exec(
        value,
      );
    if (!FURNITURE.includes(type) || !m) return { error: '링크의 배치를 읽지 못했어요.' };
    const starter = makeItem(type);
    items.push({
      ...starter,
      id: 'shared-' + ++n,
      name: TYPES[type].name,
      dims: [Number(m[1]), starter.dims[1], Number(m[2])],
      sources: ['배치 링크', starter.sources[1], '배치 링크'],
      x: Number(m[3]),
      z: Number(m[4]),
      angle: Number(m[5]),
      color: m[6] !== undefined && COLORS[m[6]] ? COLORS[m[6]] : starter.color,
    });
  }
  if (!items.length) return { error: '링크에 가구가 없어요.' };
  try {
    return { items: restoreHousingItems(plan, JSON.stringify(items)) };
  } catch {
    return { error: '링크의 배치가 이 도면에 맞지 않아요. 도면이 바뀌었을 수 있어요.' };
  }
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
    // 통로 여유는 나중에 더한 규칙일 수 있다(2026-12 주방 통로). 저장한 배치를 잃지 않게 불러오고 화면에서 알린다.
    if (
      items.some((other) => other.id === item.id) ||
      placementIssue(plan, items, item, { passages: false })
    )
      throw Error('배치 위치 오류');
    items.push(item);
  }
  return items;
}
