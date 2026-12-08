import { windowOpenings } from './windows.js';
// 각 방의 가구는 로컬 좌표를 유지하고, 집 평면도는 방 중심의 전역 위치만 저장한다.
export function roomBounds(space, position) {
  return {
    left: position.x - space.room.w / 2,
    right: position.x + space.room.w / 2,
    top: position.z - space.room.d / 2,
    bottom: position.z + space.room.d / 2,
  };
}
export function rectanglesOverlap(a, b) {
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.005 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.005
  );
}
// 문 설정. 폭은 직접 정하지 않으면 80cm 가정이고, offset은 맞닿은 벽 구간의 가운데에서 떨어진 거리(m)다.
export const DOOR = { width: 0.8, min: 0.6, max: 1.2, margin: 0.05 };
const samePair = (door, a, b) =>
  (door.rooms[0] === a && door.rooms[1] === b) || (door.rooms[0] === b && door.rooms[1] === a);
export const findDoor = (floorplan, a, b) => floorplan?.doors?.find((d) => samePair(d, a, b));
function normalizeDoors(value, list) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error('집 평면도의 문 설정이 올바르지 않아요.');
  const ids = new Set(list.map((r) => r.roomId)),
    doors = [];
  for (const d of value) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.rooms) || d.rooms.length !== 2)
      throw Error('집 평면도의 문 설정이 올바르지 않아요.');
    const [a, b] = d.rooms;
    // 지운 공간의 문 설정은 버린다.
    if (a === b || !ids.has(a) || !ids.has(b) || doors.some((x) => samePair(x, a, b))) continue;
    const door = { rooms: [a, b] };
    if (d.offset !== undefined) {
      if (typeof d.offset !== 'number' || !Number.isFinite(d.offset) || Math.abs(d.offset) > 30)
        throw Error('문 위치는 벽 가운데에서 30m 안으로 입력해주세요.');
      door.offset = d.offset || 0;
    }
    if (d.width !== undefined) {
      if (typeof d.width !== 'number' || !(d.width >= DOOR.min && d.width <= DOOR.max))
        throw Error('문 폭은 60~120cm로 입력해주세요.');
      door.width = d.width;
    }
    if (d.closed === true) door.closed = true;
    if (d.flip === true) door.flip = true;
    // 벽 없이 트인 통로(거실·주방·현관처럼 한 바닥으로 이어진 곳). 폭·위치 없이 맞닿은 구간 전체를 연다.
    if (d.open === true) {
      door.open = true;
      delete door.width;
      delete door.offset;
      delete door.flip;
    }
    if (Object.keys(door).length > 1) doors.push(door);
  }
  return doors;
}
export function normalizeFloorplan(value, list) {
  if (
    value !== undefined &&
    (!value || typeof value !== 'object' || !value.positions || typeof value.positions !== 'object')
  )
    throw Error('집 평면도 위치가 올바르지 않아요.');
  const positions = {};
  let right = -Infinity;
  for (const r of list) {
    const p =
      value?.positions && Object.hasOwn(value.positions, r.roomId)
        ? value.positions[r.roomId]
        : undefined;
    if (
      p &&
      ![p.x, p.z].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 200)
    )
      throw Error('공간 위치는 -200~200m로 입력해주세요.');
    Object.defineProperty(positions, r.roomId, {
      value: p
        ? { x: p.x, z: p.z }
        : { x: Number.isFinite(right) ? right + r.room.w / 2 : 0, z: 0 },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    right = Math.max(right, positions[r.roomId].x + r.room.w / 2);
  }
  const doors = normalizeDoors(value?.doors, list);
  const entrances = normalizeEntrances(value?.entrances, list);
  return {
    positions,
    ...(doors.length ? { doors } : {}),
    ...(entrances.length ? { entrances } : {}),
  };
}
export function floorplanWarnings(list, floorplan) {
  const conflicts = new Set();
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      if (
        rectanglesOverlap(
          roomBounds(list[i], floorplan.positions[list[i].roomId]),
          roomBounds(list[j], floorplan.positions[list[j].roomId]),
        )
      ) {
        conflicts.add(list[i].roomId);
        conflicts.add(list[j].roomId);
      }
    }
  return conflicts;
}
// 두 공간이 맞닿은 벽 구간. start~end는 벽을 따라 잰 전역 좌표다.
export function sharedWall(a, ap, b, bp) {
  const A = roomBounds(a, ap),
    B = roomBounds(b, bp);
  const z0 = Math.max(A.top, B.top),
    z1 = Math.min(A.bottom, B.bottom);
  if (Math.min(Math.abs(A.right - B.left), Math.abs(A.left - B.right)) < 0.02 && z1 - z0 > 0.02) {
    const aFirst = Math.abs(A.right - B.left) < 0.02;
    return { vertical: true, at: aFirst ? A.right : A.left, start: z0, end: z1, aFirst };
  }
  const x0 = Math.max(A.left, B.left),
    x1 = Math.min(A.right, B.right);
  if (Math.min(Math.abs(A.bottom - B.top), Math.abs(A.top - B.bottom)) < 0.02 && x1 - x0 > 0.02) {
    const aFirst = Math.abs(A.bottom - B.top) < 0.02;
    return { vertical: false, at: aFirst ? A.bottom : A.top, start: x0, end: x1, aFirst };
  }
  return null;
}
// 벽 구간 안에서 문이 놓일 자리. 문을 낼 길이가 안 되면 null이다.
// 직접 정한 위치가 구간을 벗어나면 구간 안으로 당겨 그리되 저장한 값은 바꾸지 않는다.
export function doorPlacement(wall, door = {}) {
  if (door.open) {
    const length = wall.end - wall.start;
    return length >= DOOR.min
      ? { width: length, center: (wall.start + wall.end) / 2, reach: 0, length }
      : null;
  }
  const length = wall.end - wall.start,
    usable = length - 2 * DOOR.margin,
    want = door.width ?? DOOR.width;
  if (usable + 1e-9 < Math.min(want, DOOR.width)) return null;
  const width = Math.min(want, Math.floor(usable * 100 + 1e-6) / 100),
    half = width / 2 + DOOR.margin,
    mid = (wall.start + wall.end) / 2,
    reach = Math.max(0, length / 2 - half);
  return {
    width,
    center: mid + Math.max(-reach, Math.min(reach, door.offset || 0)),
    reach,
    length,
  };
}

// 벽 끝의 여백과 창을 뺀 뒤 문 폭이 들어가는 구간을 돌려준다.
export function doorGaps(wall, windows, width = DOOR.width) {
  const blocked = windows
    .filter(
      (o) =>
        o.vertical === wall.vertical &&
        o.sill < 2.05 &&
        Math.abs((o.vertical ? o.x : o.z) - wall.at) < 0.02,
    )
    .map((o) => [(o.vertical ? o.z : o.x) - o.width / 2, (o.vertical ? o.z : o.x) + o.width / 2])
    .sort((a, b) => a[0] - b[0]);
  const slots = [];
  const limit = wall.end - DOOR.margin;
  let at = wall.start + DOOR.margin;
  for (const [start, end] of blocked) {
    if (start >= limit) break;
    if (start - at >= width - 1e-6) slots.push([at, start]);
    at = Math.max(at, end);
  }
  if (limit - at >= width - 1e-6) slots.push([at, limit]);
  return slots;
}

// 맞닿은 벽의 문. 폭을 정하지 않았으면 80cm 가정이고 위치를 정하지 않았으면 구간 가운데다.
// side는 문짝이 열리는 쪽(+1: +x 또는 +z, -1: 반대)이며 기본은 더 넓은 공간 쪽이다.
export function sharedOpening(a, ap, b, bp, door = {}) {
  const wall = sharedWall(a, ap, b, bp),
    place = wall && !door.closed ? doorPlacement(wall, door) : null;
  if (!place) return null;
  // 자동 문은 창문을 피한 빈 구간으로 옮긴다. 직접 정한 문은 ops에서 충돌을 거절한다.
  if (
    !door.open &&
    door.offset === undefined &&
    (a.room.windows?.length || b.room.windows?.length)
  ) {
    const windows = [...windowOpenings(a.room, ap), ...windowOpenings(b.room, bp)];
    const slots = doorGaps(wall, windows, place.width);
    if (!slots.length) return null;
    place.center = slots
      .map(([lo, hi]) =>
        Math.max(lo + place.width / 2, Math.min(hi - place.width / 2, place.center)),
      )
      .sort((x, y) => Math.abs(x - place.center) - Math.abs(y - place.center))[0];
  }
  // 넓이가 같으면 왼쪽·위쪽 공간으로 연다. 두 공간의 순서를 바꿔 불러도 결과가 같다.
  const areaA = a.room.w * a.room.d,
    areaB = b.room.w * b.room.d,
    side = (areaA > areaB || (areaA === areaB && wall.aFirst)) === wall.aFirst ? -1 : 1;
  return {
    x: wall.vertical ? wall.at : place.center,
    z: wall.vertical ? place.center : wall.at,
    vertical: wall.vertical,
    width: place.width,
    side: door.flip ? -side : side,
    // 위치나 폭을 직접 정한 문인지. 화면에서 가정값과 구별해 그린다.
    custom: door.offset !== undefined || door.width !== undefined,
    measured: door.width !== undefined,
    ...(door.open ? { open: true } : {}),
  };
}
// 문을 낼 수 있는 맞닿은 벽 전부. 막아 둔 벽도 다시 열 수 있게 함께 돌려준다.
export function connections(list, floorplan) {
  const found = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i],
        b = list[j],
        ap = floorplan.positions[a.roomId],
        bp = floorplan.positions[b.roomId];
      if (!ap || !bp) continue;
      const wall = sharedWall(a, ap, b, bp),
        door = findDoor(floorplan, a.roomId, b.roomId) || {},
        place = wall && doorPlacement(wall, door);
      if (!place) continue;
      const opening = sharedOpening(a, ap, b, bp, door);
      found.push({
        ids: [a.roomId, b.roomId],
        names: [a.name, b.name],
        wall,
        door,
        ...place,
        center: opening ? (opening.vertical ? opening.z : opening.x) : place.center,
        closed: !!door.closed || !opening,
        opening,
      });
    }
  return found;
}
// 한 공간의 벽에 난 연결 문을 그 공간의 로컬 좌표로 옮긴다. inward는 문짝이 이 공간 안으로 열리는지다.
export function roomOpenings(list, floorplan, roomId) {
  const self = list.find((r) => r.roomId === roomId),
    p = self && floorplan.positions[roomId];
  if (!p) return [];
  const found = [];
  for (const other of list) {
    if (other.roomId === roomId || !floorplan.positions[other.roomId]) continue;
    const o = sharedOpening(
      self,
      p,
      other,
      floorplan.positions[other.roomId],
      findDoor(floorplan, roomId, other.roomId),
    );
    if (!o) continue;
    const x = o.x - p.x,
      z = o.z - p.z,
      positive = o.vertical ? x > 0 : z > 0;
    found.push({
      x,
      z,
      vertical: o.vertical,
      width: o.width,
      wall: o.vertical ? (positive ? 'right' : 'left') : positive ? 'front' : 'back',
      side: o.side,
      inward: o.side > 0 !== positive,
      custom: o.custom,
      measured: o.measured,
      ...(o.open ? { open: true } : {}),
      roomId: other.roomId,
      name: other.name,
      type: other.room.type,
    });
  }
  const ext = exteriorLinks(list, floorplan).find((l) => l.ids[0] === roomId && !l.closed);
  if (ext?.opening) {
    const o = ext.opening;
    found.push({
      ...o,
      x: o.x - p.x,
      z: o.z - p.z,
      inward: !ext.door.flip,
      roomId: OUTSIDE,
      name: '집 밖',
      type: 'outside',
    });
  }
  return found;
}
// 문짝 기호의 기준점. 경첩에서 along 방향이 닫힌 문, leaf 방향이 열린 문이다(2D·3D 공용).
export function doorSwing(o) {
  return o.vertical
    ? { hinge: [o.x, o.z + o.width / 2], along: [0, -1], leaf: [o.side, 0] }
    : { hinge: [o.x - o.width / 2, o.z], along: [1, 0], leaf: [0, o.side] };
}

export const OUTSIDE = '@outside';
export const ENTRY_WALLS = {
  back: '뒤쪽 벽',
  right: '오른쪽 벽',
  front: '앞쪽 벽',
  left: '왼쪽 벽',
};
function normalizeEntrances(value, list) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 12) throw Error('현관문 목록이 올바르지 않아요.');
  const result = [];
  for (const d of value) {
    const r = list.find((r) => r.roomId === d?.roomId);
    if (!d || typeof d.roomId !== 'string') throw Error('현관문 공간을 확인해 주세요.');
    if (!r) continue; // 삭제한 공간의 현관문은 함께 제거한다.
    if (r.room.type !== 'entry' || result.some((v) => v.roomId === d.roomId))
      throw Error('현관에는 외부 현관문을 하나씩 놓아요.');
    if (
      !Object.hasOwn(ENTRY_WALLS, d.wall) ||
      !Number.isFinite(d.width) ||
      d.width < DOOR.min ||
      d.width > DOOR.max ||
      !Number.isFinite(d.offset) ||
      Math.abs(d.offset) > 30
    )
      throw Error('현관문 벽·위치·폭을 확인해 주세요.');
    for (const key of ['flip', 'closed', 'draft', 'widthSet', 'positionSet'])
      if (d[key] !== undefined && typeof d[key] !== 'boolean')
        throw Error('현관문 설정값을 확인해 주세요.');
    result.push({
      roomId: d.roomId,
      wall: d.wall,
      width: d.width,
      offset: d.offset,
      ...(d.flip ? { flip: true } : {}),
      ...(d.closed ? { closed: true } : {}),
      ...(d.draft ? { draft: true } : {}),
      ...(d.widthSet ? { widthSet: true } : {}),
      ...(d.positionSet ? { positionSet: true } : {}),
    });
  }
  return result;
}
export function exteriorWall(space, position, side) {
  const b = roomBounds(space, position),
    vertical = side === 'left' || side === 'right';
  return {
    vertical,
    at: vertical ? (side === 'left' ? b.left : b.right) : side === 'back' ? b.top : b.bottom,
    start: vertical ? b.top : b.left,
    end: vertical ? b.bottom : b.right,
  };
}
export function exteriorLinks(list, floorplan) {
  return (floorplan?.entrances || []).flatMap((door) => {
    const r = list.find((r) => r.roomId === door.roomId),
      p = floorplan.positions[door.roomId];
    if (!r || !p) return [];
    const wall = exteriorWall(r, p, door.wall),
      center = (wall.start + wall.end) / 2 + door.offset;
    const inwardSide = ['right', 'front'].includes(door.wall) ? -1 : 1;
    const opening = {
      x: wall.vertical ? wall.at : center,
      z: wall.vertical ? center : wall.at,
      vertical: wall.vertical,
      width: door.width,
      side: door.flip ? -inwardSide : inwardSide,
      wall: door.wall,
      exterior: true,
      custom: !door.draft,
      measured: !!door.widthSet,
    };
    return [
      {
        ids: [door.roomId, OUTSIDE],
        names: [r.name, '집 밖'],
        door,
        wall,
        width: door.width,
        center,
        length: wall.end - wall.start,
        closed: !!door.closed,
        opening: door.closed ? null : opening,
        exterior: true,
      },
    ];
  });
}
export const doorLinks = (list, plan) => [...connections(list, plan), ...exteriorLinks(list, plan)];
// 외부 현관문은 다른 공간과 맞닿은 벽·창을 피해 노출된 외벽에만 둔다.
export function assertExteriorDoors(list, plan) {
  for (const link of exteriorLinks(list, plan)) {
    if (link.closed) continue;
    const { wall, width, center, ids, door } = link,
      start = center - width / 2,
      end = center + width / 2;
    if (start < wall.start + DOOR.margin - 1e-6 || end > wall.end - DOOR.margin + 1e-6)
      throw Error('현관문이 벽 끝을 벗어나요. 문 위치나 폭을 줄여 주세요.');
    const self = list.find((r) => r.roomId === ids[0]);
    if (self.room.h < 2.1)
      throw Error('높이 2.05m 현관문을 놓으려면 천장을 2.1m 이상으로 정해 주세요.');
    for (const other of list.filter((r) => r.roomId !== ids[0])) {
      const shared = sharedWall(self, plan.positions[ids[0]], other, plan.positions[other.roomId]);
      if (
        shared &&
        shared.vertical === wall.vertical &&
        Math.abs(shared.at - wall.at) < 0.02 &&
        Math.min(end, shared.end) - Math.max(start, shared.start) > 0.005
      )
        throw Error('현관문 앞에 다른 공간이 있어요. 집 밖으로 나가는 외벽을 골라 주세요.');
    }
    for (const w of windowOpenings(self.room, plan.positions[self.roomId])) {
      if (
        w.wall === door.wall &&
        w.sill < 2.05 &&
        Math.min(end, (w.vertical ? w.z : w.x) + w.width / 2) -
          Math.max(start, (w.vertical ? w.z : w.x) - w.width / 2) >
          0.001
      )
        throw Error('창문과 현관문이 겹쳐요. 벽이나 위치를 바꿔 주세요.');
    }
  }
}
