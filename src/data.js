import { normalizeAngle } from './angles.js';
import { validRoomDim, ROOM_RANGE_MESSAGE } from './room-limits.js';
import { validateWindows, windowOpenings } from './windows.js';
import { TYPES, ROOM_TYPES, FLAT_TYPES, makeRoom } from './catalog.js';
import { defaultAvatar, validateAvatar } from './avatar.js';
import { normalizeFloorplan, roomOpenings, assertExteriorDoors, OUTSIDE } from './floorplan.js';
export { TYPES, ROOM_TYPES, makeRoom } from './catalog.js';
export const COLORS = ['#b29a80', '#e5ddcc', '#83917d', '#bc8065', '#8495a5', '#575c58'];
export const DEFAULT_SOURCE = '유형 기본값';
export const newId = () =>
  globalThis.crypto?.randomUUID?.() || `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function makeItem(type = 'sofa') {
  return {
    id: newId(),
    type,
    name: `나의 ${TYPES[type].name}`,
    dims: [...TYPES[type].dims],
    sources: [DEFAULT_SOURCE, DEFAULT_SOURCE, DEFAULT_SOURCE],
    color: COLORS[0],
    x: 0,
    z: 0,
    angle: 0,
  };
}
export function freshState() {
  const roomId = newId();
  return {
    roomOrder: [roomId],
    version: 5,
    roomId,
    otherRooms: [],
    name: '나의 첫 번째 방',
    room: makeRoom(),
    items: [],
    grid: true,
    dimensions: true,
    snap: true,
    view: '3d',
    scope: 'room',
    avatar: defaultAvatar(),
    floorplan: { positions: { [roomId]: { x: 0, z: 0 } } },
  };
}
export function exampleState() {
  const s = freshState();
  s.name = '햇살이 드는 작은 방';
  for (const [type, x, z, angle, color] of [
    ['bed', -0.95, -0.8, 0, COLORS[1]],
    ['desk', 1.1, -1.55, 0, COLORS[0]],
    ['chair', 1.1, -0.7, 180, COLORS[2]],
    ['shelf', -1.75, 1.15, 90, COLORS[0]],
  ]) {
    s.items.push({ ...makeItem(type), name: TYPES[type].name, x, z, angle, color });
  }
  return s;
}
const finite = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
function validateSpace(v, roomIds) {
  if (!v || !v.room || !Array.isArray(v.items) || v.items.length > 100)
    throw Error('룸꾸 배치 파일인지 확인해주세요.');
  for (const k of ['w', 'd', 'h']) if (!validRoomDim(k, v.room[k])) throw Error(ROOM_RANGE_MESSAGE);
  const id = v.roomId || v.id || newId();
  if (typeof id !== 'string' || !id || id === OUTSIDE || id.length > 100 || roomIds.has(id))
    throw Error('공간 ID가 올바르지 않습니다.');
  roomIds.add(id);
  const ids = new Set();
  const items = v.items.map((a) => {
    if (
      !a ||
      !Object.hasOwn(TYPES, a.type) ||
      typeof a.id !== 'string' ||
      a.id.length > 100 ||
      ids.has(a.id) ||
      typeof a.name !== 'string' ||
      a.name.length > 100 ||
      !/^#[0-9a-f]{6}$/i.test(a.color) ||
      !Array.isArray(a.dims) ||
      a.dims.length !== 3 ||
      !a.dims.every((n) => finite(n, 1, 1500)) ||
      ![a.x, a.z].every((n) => finite(n, -100, 100)) ||
      !finite(a.angle, -36000, 36000)
    )
      throw Error('가구 데이터가 올바르지 않습니다.');
    ids.add(a.id);
    const sources =
      Array.isArray(a.sources) && a.sources.length === 3
        ? a.sources.map((s) => (typeof s === 'string' ? s.slice(0, 120) : DEFAULT_SOURCE))
        : [DEFAULT_SOURCE, DEFAULT_SOURCE, DEFAULT_SOURCE];
    return {
      id: a.id,
      name: a.name,
      type: a.type,
      color: a.color,
      dims: [...a.dims],
      sources,
      x: a.x,
      z: a.z,
      angle: normalizeAngle(a.angle),
      ...(a.origin === 'home' ? { origin: 'home' } : {}),
    };
  });
  const room = makeRoom(Object.hasOwn(ROOM_TYPES, v.room.type) ? v.room.type : 'studio');
  for (const k of ['w', 'd', 'h']) {
    room[k] = v.room[k];
    room.sources[k] =
      typeof v.room.sources?.[k] === 'string' ? v.room.sources[k].slice(0, 120) : '불러온 치수';
  }
  for (const k of ['wallColor', 'floorColor'])
    if (/^#[0-9a-f]{6}$/i.test(v.room[k])) room[k] = v.room[k];
  room.windows = validateWindows(v.room.windows, room);
  return {
    roomId: id,
    name: typeof v.name === 'string' ? v.name.slice(0, 100) : '불러온 방',
    room,
    items,
  };
}
export function validateState(v) {
  if (!v || ![1, 2, 3, 4, 5].includes(v.version)) throw Error('룸꾸 배치 파일인지 확인해주세요.');
  if (v.otherRooms !== undefined && (!Array.isArray(v.otherRooms) || v.otherRooms.length > 11))
    throw Error('공간은 최대 12개까지 저장할 수 있어요.');
  const ids = new Set(),
    active = validateSpace(v, ids),
    others = (v.otherRooms || []).map((r) => validateSpace(r, ids));
  const order = Array.isArray(v.roomOrder)
    ? v.roomOrder.filter((id, i, a) => ids.has(id) && a.indexOf(id) === i)
    : [];
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const list = [active, ...others].sort(
    (a, b) => order.indexOf(a.roomId) - order.indexOf(b.roomId),
  );
  const floorplan = normalizeFloorplan(v.floorplan, list);
  assertExteriorDoors(list, floorplan);
  return {
    ...freshState(),
    ...active,
    otherRooms: others,
    roomOrder: order,
    grid: v.grid !== false,
    dimensions: v.dimensions !== false,
    snap: v.snap !== false,
    view: v.view === '2d' ? '2d' : '3d',
    scope: v.scope === 'house' ? 'house' : 'room',
    avatar: validateAvatar(v.avatar, list),
    floorplan,
  };
}
export function spaces(s) {
  const a = [{ roomId: s.roomId, name: s.name, room: s.room, items: s.items }, ...s.otherRooms];
  return a.sort(
    (x, y) => (s.roomOrder || []).indexOf(x.roomId) - (s.roomOrder || []).indexOf(y.roomId),
  );
}
export function switchRoom(s, id) {
  const target = s.otherRooms.find((r) => r.roomId === id);
  if (!target) return false;
  const active = { roomId: s.roomId, name: s.name, room: s.room, items: s.items };
  s.otherRooms = s.otherRooms.filter((r) => r.roomId !== id);
  s.otherRooms.push(active);
  Object.assign(s, target);
  return true;
}
export function addRoom(s, type = 'studio') {
  if (s.otherRooms.length >= 11) throw Error('공간은 최대 12개까지 저장할 수 있어요.');
  const roomId = newId();
  s.roomOrder ||= [s.roomId];
  s.otherRooms.push({
    roomId,
    name: `나의 ${ROOM_TYPES[type].name}`,
    room: makeRoom(type),
    items: [],
  });
  s.roomOrder.push(roomId);
  s.floorplan = normalizeFloorplan(s.floorplan, spaces(s));
  switchRoom(s, roomId);
  return roomId;
}
export function footprint(item) {
  const a = (item.angle * Math.PI) / 180;
  return {
    w: (Math.abs(Math.cos(a)) * item.dims[0] + Math.abs(Math.sin(a)) * item.dims[2]) / 100,
    d: (Math.abs(Math.sin(a)) * item.dims[0] + Math.abs(Math.cos(a)) * item.dims[2]) / 100,
  };
}
export function clampItem(item, room) {
  const f = footprint(item),
    mx = Math.max(0, room.w - f.w) / 2,
    mz = Math.max(0, room.d - f.d) / 2;
  item.x = Math.max(-mx, Math.min(mx, item.x));
  item.z = Math.max(-mz, Math.min(mz, item.z));
  return f.w > room.w + 0.001 || f.d > room.d + 0.001 || item.dims[1] / 100 > room.h;
}
// 의자와 벤치는 책상이나 식탁 밑으로 밀어 넣어 쓴다. 앉는 가구와 탁자가 겹친 것은 겹침으로 치지 않는다.
const SEATS = new Set(['chair', 'office_chair', 'stool', 'bench', 'high_chair']);
const TABLES = new Set([
  'desk',
  'dining',
  'island',
  'bar_table',
  'standing_desk',
  'kids_desk',
  'vanity',
]);
export const tucked = (a, b) =>
  (SEATS.has(a.type) && TABLES.has(b.type)) || (SEATS.has(b.type) && TABLES.has(a.type));
export function overlaps(a, b) {
  if (FLAT_TYPES.has(a.type) || FLAT_TYPES.has(b.type)) return false;
  const aa = (a.angle * Math.PI) / 180,
    bb = (b.angle * Math.PI) / 180;
  const ax = [
      [Math.cos(aa), -Math.sin(aa)],
      [Math.sin(aa), Math.cos(aa)],
    ],
    bx = [
      [Math.cos(bb), -Math.sin(bb)],
      [Math.sin(bb), Math.cos(bb)],
    ];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1],
    delta = [a.x - b.x, a.z - b.z];
  for (const axis of [...ax, ...bx]) {
    const ra =
      (a.dims[0] * Math.abs(dot(ax[0], axis)) + a.dims[2] * Math.abs(dot(ax[1], axis))) / 200;
    const rb =
      (b.dims[0] * Math.abs(dot(bx[0], axis)) + b.dims[2] * Math.abs(dot(bx[1], axis))) / 200;
    if (Math.abs(dot(delta, axis)) >= ra + rb - 0.005) return false;
  }
  return true;
}
// 문 앞에 비워 둘 자리. 이 방 쪽으로 열리는 문은 문짝이 도는 폭만큼, 반대로 열리는 문은 드나들 50cm만 본다.
// 양옆 여유는 5cm다. 설비 배치(house-geometry의 doorZone)와 같은 기준이다.
export function doorZones(s) {
  if (!s.roomId || !s.floorplan?.positions) return [];
  return roomOpenings(spaces(s), s.floorplan, s.roomId).map((o, n) => {
    // 트인 통로는 문짝이 없으니 드나들 50cm만 비운다.
    const depth = o.inward && !o.open ? o.width + 0.05 : 0.5,
      along = (o.open ? Math.min(o.width, 1.2) + 0.1 : o.width + 0.1) * 100;
    return {
      id: `door-clearance-${n}`,
      type: 'cabinet',
      angle: 0,
      dims: o.vertical ? [depth * 100, 100, along] : [along, 100, depth * 100],
      x: o.x + (o.vertical ? (o.x > 0 ? -depth / 2 : depth / 2) : 0),
      z: o.z + (!o.vertical ? (o.z > 0 ? -depth / 2 : depth / 2) : 0),
    };
  });
}
// 창 앞 20cm에 놓인 가구 중 창 아래 높이를 넘는 것만 가림으로 표시한다.
export function windowZones(s, item) {
  return windowOpenings(s.room)
    .filter((w) => !item || item.dims[1] / 100 > w.sill + 0.01)
    .map((w) => ({
      id: `window-${w.id}`,
      type: 'cabinet',
      angle: 0,
      dims: w.vertical ? [20, 100, w.width * 100] : [w.width * 100, 100, 20],
      x: w.x + (w.vertical ? (w.x > 0 ? -0.1 : 0.1) : 0),
      z: w.z + (!w.vertical ? (w.z > 0 ? -0.1 : 0.1) : 0),
    }));
}
export function layoutWarnings(s) {
  const conflicts = new Set(),
    oversized = new Set(),
    blockedDoors = new Set(),
    blockedWindows = new Set(),
    doors = doorZones(s);
  for (let i = 0; i < s.items.length; i++) {
    const a = s.items[i],
      f = footprint(a);
    if (windowZones(s, a).some((w) => overlaps(a, w))) blockedWindows.add(a.id);
    if (doors.some((d) => overlaps(a, d))) blockedDoors.add(a.id);
    if (
      Math.abs(a.x) + f.w / 2 > s.room.w / 2 + 0.001 ||
      Math.abs(a.z) + f.d / 2 > s.room.d / 2 + 0.001 ||
      a.dims[1] / 100 > s.room.h
    )
      oversized.add(a.id);
    for (let j = i + 1; j < s.items.length; j++)
      if (overlaps(a, s.items[j]) && !tucked(a, s.items[j])) {
        conflicts.add(a.id);
        conflicts.add(s.items[j].id);
      }
  }
  return {
    conflicts,
    oversized,
    blockedDoors,
    blockedWindows,
    all: new Set([...conflicts, ...oversized, ...blockedDoors, ...blockedWindows]),
  };
}
