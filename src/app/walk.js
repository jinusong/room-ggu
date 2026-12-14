// 1인칭 걷기: 부딪힘·눈높이·앉을 자리. three.js 없이 순수 함수로 둔다(단위 m, 집 전체 좌표).
// 몸은 설정한 폭·두께의 타원으로 보고 벽과 가구 바닥 사각형에 부딪히게 한다. RADIUS는 예전 호출의 기본값이다.
import { houseLayout } from '../house-geometry.js';
import { footprint } from '../data.js';
import { seatSurface, lyingSurface } from '../seating.js';
import { bodyBlocked, bodyTouches } from './walk-body.js';

export const RADIUS = 0.22;
export const SPEED = { walk: 1.4, run: 2.8 };
// 눈높이는 키의 93%(머리 꼭대기에서 약 12cm 아래), 앉은 눈높이는 앉는 면에서 키의 45%로 둔다.
export const eyeHeight = (heightCm) => (heightCm / 100) * 0.93;
export const seatedEye = (heightCm, seatY) => seatY + (heightCm / 100) * 0.45;
// 이보다 낮은 물건(러그·매트)은 밟고 지나간다.
const LOW = 0.2;
const WALL = 0.05;

// 로컬(앞 +z) → 집 좌표. 아바타·가구와 같은 회전 규칙.
const turn = (lx, lz, deg) => {
  const a = (deg * Math.PI) / 180;
  return [lx * Math.cos(a) + lz * Math.sin(a), -lx * Math.sin(a) + lz * Math.cos(a)];
};
// 방향(yaw): 0이면 -z를 본다(three.js 카메라 기본). 로컬 앞(+z)을 보는 yaw.
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);

export function walkWorld(state, layout = houseLayout(state, { full: true })) {
  const walls = layout.walls
    .filter((w) => (w.bottom || 0) < 1.6 && (w.bottom || 0) + w.h > 0.3)
    .map((w) =>
      w.axis === 'x'
        ? { x0: w.at - WALL, x1: w.at + WALL, z0: w.start, z1: w.end, wall: true }
        : { x0: w.start, x1: w.end, z0: w.at - WALL, z1: w.at + WALL, wall: true },
    );
  const blockers = [],
    seats = [],
    items = [];
  for (const r of layout.rooms)
    for (const item of r.items) {
      const f = footprint(item),
        x = r.position.x + item.x,
        z = r.position.z + item.z;
      // 바라보고 집을 수 있는 가구. 러그처럼 낮은 가구도 고를 수 있게 높이를 2cm 이상으로 둔다.
      items.push({
        id: item.id,
        roomId: r.roomId,
        name: item.name,
        item,
        x0: x - f.w / 2,
        x1: x + f.w / 2,
        z0: z - f.d / 2,
        z1: z + f.d / 2,
        h: Math.max(0.02, item.dims[1] / 100),
      });
      if (item.dims[1] / 100 >= LOW)
        blockers.push({
          x0: x - f.w / 2,
          x1: x + f.w / 2,
          z0: z - f.d / 2,
          z1: z + f.d / 2,
          id: item.id,
        });
      const seat = seatSurface(item),
        bed = lyingSurface(item);
      if (seat || bed)
        seats.push({
          id: item.id,
          roomId: r.roomId,
          name: item.name,
          type: item.type,
          x,
          z,
          item,
          seat,
          bed,
        });
    }
  const rooms = layout.rooms.map((r) => ({
    roomId: r.roomId,
    name: r.name,
    type: r.room.type,
    cx: r.position.x,
    cz: r.position.z,
    x0: r.bounds.left,
    x1: r.bounds.right,
    z0: r.bounds.top,
    z1: r.bounds.bottom,
  }));
  // 방끼리 드나드는 자리(문·트인 통로). 시작 자리를 고를 때 현관이 집 안과 이어졌는지 본다.
  const links = layout.openings
    .filter((o) => !o.exterior)
    .map((o) => ({ ids: o.roomIds, x: o.x, z: o.z }));
  const pad = 1.2;
  const box = {
    x0: Math.min(...rooms.map((r) => r.x0)) - pad,
    x1: Math.max(...rooms.map((r) => r.x1)) + pad,
    z0: Math.min(...rooms.map((r) => r.z0)) - pad,
    z1: Math.max(...rooms.map((r) => r.z1)) + pad,
  };
  return { walls, blockers, seats, items, rooms, box, links };
}

// 한 방에서 문·통로로 걸어 갈 수 있는 방들.
export function reachable(world, roomId) {
  const seen = new Set([roomId]),
    queue = [roomId];
  while (queue.length) {
    const id = queue.shift();
    for (const l of world.links || [])
      if (l.ids.includes(id))
        for (const other of l.ids)
          if (!seen.has(other)) {
            seen.add(other);
            queue.push(other);
          }
  }
  return seen;
}

export function blocked(world, x, z, r = RADIUS, ignore = null) {
  if (x - r < world.box.x0 || x + r > world.box.x1 || z - r < world.box.z0 || z + r > world.box.z1)
    return true;
  for (const b of world.walls)
    if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return true;
  for (const b of world.blockers)
    if (b.id !== ignore && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1)
      return true;
  return false;
}

// 축을 나눠 움직여 벽을 따라 미끄러지게 한다. 얇은 몸으로도 벽을 건너뛰지 않게 쪼갠다.
export function stepWalk(world, pos, dx, dz, body) {
  const stop = body ? (x, z) => bodyBlocked(world, x, z, body) : (x, z) => blocked(world, x, z);
  const n = Math.max(
    1,
    Math.ceil(Math.hypot(dx, dz) / (body ? Math.min(body.width, body.depth) / 400 : RADIUS * 0.5)),
  );
  let { x, z } = pos;
  for (let i = 0; i < n; i++) {
    if (!stop(x + dx / n, z)) x += dx / n;
    if (!stop(x, z + dz / n)) z += dz / n;
  }
  return { x, z };
}

export const roomAt = (world, x, z) =>
  world.rooms.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) || null;

// 가장 가까운 빈자리를 나선으로 찾는다.
export function freeSpot(world, x, z, radius = RADIUS) {
  if (!blocked(world, x, z, radius)) return { x, z };
  for (let d = 0.1; d < 3; d += 0.1)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2,
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d;
      if (!blocked(world, px, pz, radius) && roomAt(world, px, pz)) return { x: px, z: pz };
    }
  return null;
}

// 시작 자리: 서 있는 아바타 → 현관 → 가장 큰 방 가운데. 현관이 문·통로로 집 안과 이어지지 않았으면
// 현관에 갇히므로 가장 큰 방에서 시작한다. 현관에서 시작하면 집 안으로 들어가는 문 쪽을 바라본다.
export function startSpot(world, { avatar, radius = RADIUS } = {}) {
  const center = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
  let at = avatar ? { x: avatar.x, z: avatar.z } : null;
  const big = world.rooms.reduce((a, b) =>
    (b.x1 - b.x0) * (b.z1 - b.z0) > (a.x1 - a.x0) * (a.z1 - a.z0) ? b : a,
  );
  const entry = world.rooms.find(
    (r) => r.type === 'entry' && (r === big || reachable(world, r.roomId).has(big.roomId)),
  );
  if (!at || !roomAt(world, at.x, at.z)) at = center(entry || big);
  const spot =
      freeSpot(world, at.x, at.z, radius) || freeSpot(world, big.cx, big.cz, radius) || center(big),
    here = roomAt(world, spot.x, spot.z),
    door = entry && here === entry && (world.links || []).find((l) => l.ids.includes(entry.roomId));
  const target = door ? { x: door.x, z: door.z } : center(big === here && entry ? entry : big);
  const look =
    Math.hypot(target.x - spot.x, target.z - spot.z) > 0.3
      ? yawOf(target.x - spot.x, target.z - spot.z)
      : 0;
  return { ...spot, yaw: look };
}

// 바라보는 쪽 1.4m 안의 앉을 자리. 가까운 것부터.
export function seatAhead(world, pos, yaw) {
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw);
  return (
    world.seats
      .map((s) => {
        const dx = s.x - pos.x,
          dz = s.z - pos.z,
          dist = Math.hypot(dx, dz),
          dot = dist ? (dx * fx + dz * fz) / dist : 1;
        return { s, dist, dot };
      })
      .filter((v) => v.dist < 1.6 && v.dot > 0.3)
      .sort((a, b) => a.dist - b.dist)[0]?.s || null
  );
}

// 앉은 눈 위치와 바라보는 방향. 의자·소파는 앞을, 침대는 가까운 옆 가장자리에 앉아 바깥을 본다.
export function sitView(seat, heightCm, from) {
  const { item } = seat;
  if (seat.seat) {
    const s = seat.seat,
      back = s.back ?? -item.dims[2] / 200 + 0.08,
      lz = (back + s.front) / 2 - 0.02;
    const [ox, oz] = turn(0, lz, item.angle),
      [fx, fz] = turn(0, 1, item.angle);
    return { x: seat.x + ox, z: seat.z + oz, eye: seatedEye(heightCm, s.y), yaw: yawOf(fx, fz) };
  }
  const b = seat.bed,
    w = item.dims[0] / 100;
  // 다가온 쪽 옆면에 앉는다.
  const a = (item.angle * Math.PI) / 180,
    rx = (from.x - seat.x) * Math.cos(a) - (from.z - seat.z) * Math.sin(a),
    side = rx >= 0 ? 1 : -1,
    lz = b.head + b.length * 0.55;
  const [ox, oz] = turn(side * (w / 2 - 0.22), lz, item.angle),
    [fx, fz] = turn(side, 0, item.angle);
  return { x: seat.x + ox, z: seat.z + oz, eye: seatedEye(heightCm, b.y), yaw: yawOf(fx, fz) };
}

// 일어서면 앉은 자리 앞(바라보던 쪽)의 빈자리에 선다. 없으면 앉기 전 자리로 돌아간다.
export function standUp(world, view, before, body) {
  const fx = -Math.sin(view.yaw),
    fz = -Math.cos(view.yaw);
  for (const d of [0.55, 0.75, 0.95, 1.2]) {
    const x = view.x + fx * d,
      z = view.z + fz * d;
    if (roomAt(world, x, z) && !(body ? bodyBlocked(world, x, z, body) : blocked(world, x, z)))
      return { x, z };
  }
  return before;
}

// ---------- 1인칭 편집: 조준점으로 가구를 고르고 바닥에 내려놓는다 ----------
export const REACH = 3.5; // 손이 닿는 거리(m). 이보다 먼 가구는 집지 않는다.
const WALL_TOP = 2.6;

// 눈에서 화면 가운데로 나가는 방향. 카메라는 YXZ 순서로 yaw 다음 pitch를 돌린다.
export const rayDir = (yaw, pitch) => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});

// 축에 나란한 상자와 반직선이 처음 만나는 거리. 만나지 않으면 Infinity.
export function rayBox(o, d, b) {
  let t0 = 0,
    t1 = Infinity;
  for (const [p, v, lo, hi] of [
    [o.x, d.x, b.x0, b.x1],
    [o.y, d.y, b.y0 ?? 0, b.y1],
    [o.z, d.z, b.z0, b.z1],
  ]) {
    if (Math.abs(v) < 1e-9) {
      if (p < lo || p > hi) return Infinity;
      continue;
    }
    let a = (lo - p) / v,
      c = (hi - p) / v;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

const wallT = (world, o, d) =>
  Math.min(Infinity, ...world.walls.map((w) => rayBox(o, d, { ...w, y0: 0, y1: WALL_TOP })));

// 조준점이 가리키는 가구와 바닥. 벽 너머의 가구와 바닥은 고르지 않는다.
export function aimAt(world, o, d, { ignore = null, reach = REACH } = {}) {
  const wall = wallT(world, o, d);
  let item = null,
    t = Infinity;
  for (const i of world.items) {
    if (i.id === ignore) continue;
    const hit = rayBox(o, d, { x0: i.x0, x1: i.x1, z0: i.z0, z1: i.z1, y0: 0, y1: i.h });
    if (hit < t) {
      t = hit;
      item = i;
    }
  }
  if (t > wall || t > reach) item = null;
  let floor = null;
  if (d.y < -0.02) {
    const tf = -o.y / d.y;
    if (tf < wall) floor = { x: o.x + d.x * tf, z: o.z + d.z * tf, t: tf };
  }
  return { item, t: item ? t : Infinity, floor, wall };
}

// 들고 있는 가구를 놓을 바닥 위치. 조준점이 바닥을 가리키면 그 점, 멀거나 위를 보면
// 앞으로 near(기본 2m, 큰 가구는 더 멀리)만큼, 앞쪽 벽이 가까우면 벽 바로 앞으로 끌어온다.
export function holdSpot(world, pos, eye, yaw, pitch, reach = REACH, near = 2) {
  const o = { x: pos.x, y: eye, z: pos.z },
    d = rayDir(yaw, pitch);
  const { floor } = aimAt(world, o, d, { reach: 0 });
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw);
  if (floor) {
    const far = Math.hypot(floor.x - pos.x, floor.z - pos.z);
    if (far <= reach) return { x: floor.x, z: floor.z };
  }
  const flat = { x: fx, y: 0, z: fz };
  const wall = wallT(world, { x: pos.x, y: 0.5, z: pos.z }, flat);
  const dist = Math.max(0.6, Math.min(reach, Math.max(2, near), wall - 0.3));
  return { x: pos.x + fx * dist, z: pos.z + fz * dist };
}

// 내려놓을 상자가 서 있는 사람 자리를 덮는지. 덮으면 그 자리에서 움직일 수 없게 된다.
export const coversPlayer = (pos, b, r = RADIUS) =>
  typeof r === 'object'
    ? bodyTouches(r, pos.x, pos.z, b)
    : pos.x + r > b.x0 && pos.x - r < b.x1 && pos.z + r > b.z0 && pos.z - r < b.z1;

export const snap = (v, step = 0.05) => Math.round(v / step) * step;
