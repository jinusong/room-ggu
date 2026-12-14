import { bodyMeasurements } from '../avatar.js';

// 어깨와 몸통을 위에서 본 타원으로 근사한다. 직접 입력한 치수가 없으면 키로 추정한다.
export function walkBody(heightCm = 170, yaw = 0, avatar) {
  const { width, depth } = bodyMeasurements(heightCm, avatar);
  const a = width / 200,
    b = depth / 200,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return {
    width,
    depth,
    yaw,
    rx: Math.hypot(c * a, s * b),
    rz: Math.hypot(s * a, c * b),
    ux: c / a,
    uz: -s / a,
    vx: s / b,
    vz: c / b,
  };
}

// 타원 좌표계로 바꿔 사각형의 각 변과 중심 사이 최단 거리를 단위원과 비교한다.
function touches(body, x, z, box) {
  const { rx, rz, ux, uz, vx, vz } = body;
  const x0 = box.x0 - x,
    x1 = box.x1 - x,
    z0 = box.z0 - z,
    z1 = box.z1 - z;
  if (x0 >= rx || x1 <= -rx || z0 >= rz || z1 <= -rz) return false;
  if (x0 <= 0 && x1 >= 0 && z0 <= 0 && z1 >= 0) return true;
  function edge(px, pz, dx, dz) {
    const u = px * ux + pz * uz,
      v = px * vx + pz * vz;
    const du = dx * ux + dz * uz,
      dv = dx * vx + dz * vz;
    const t = Math.max(0, Math.min(1, -(u * du + v * dv) / (du * du + dv * dv || 1)));
    return (u + t * du) ** 2 + (v + t * dv) ** 2 < 1 - 1e-9;
  }
  return (
    edge(x0, z0, x1 - x0, 0) ||
    edge(x0, z1, x1 - x0, 0) ||
    edge(x0, z0, 0, z1 - z0) ||
    edge(x1, z0, 0, z1 - z0)
  );
}
export { touches as bodyTouches };

export function bodyBlocked(world, x, z, body) {
  const b = world.box;
  if (x - body.rx < b.x0 || x + body.rx > b.x1 || z - body.rz < b.z0 || z + body.rz > b.z1)
    return true;
  return (
    world.walls.some((w) => touches(body, x, z, w)) ||
    world.blockers.some((i) => touches(body, x, z, i))
  );
}

// 고개는 자유롭게 돌려도 몸은 회전 도중 벽이나 가구에 걸리면 원래 방향을 유지한다.
export function turnBody(world, pos, body, heightCm, yaw, avatar) {
  const angle = Math.atan2(Math.sin(yaw - body.yaw), Math.cos(yaw - body.yaw));
  const profile = avatar || { shoulderCm: body.width, depthCm: body.depth };
  const n = Math.ceil(Math.abs(angle) / (Math.PI / 36));
  let next = body;
  for (let i = 1; i <= n; i++) {
    next = walkBody(heightCm, body.yaw + (angle * i) / n, profile);
    if (bodyBlocked(world, pos.x, pos.z, next)) return null;
  }
  return next;
}

// 같은 방에서 마주 보는 가구 한 쌍을 골라 틈의 중앙선 위에 선다.
// 모서리끼리만 가까운 배치와 다른 가구에 가로막힌 시작점은 제외한다.
export function gapPairs(items) {
  const pairs = [];
  for (const a of items)
    for (const b of items) {
      if (a.roomId !== b.roomId || a === b || a.h < 0.2 || b.h < 0.2) continue;
      for (const [u, v] of [
        ['x', 'z'],
        ['z', 'x'],
      ]) {
        const gap = b[u + '0'] - a[u + '1'];
        if (gap <= 0) continue;
        const lo = Math.max(a[v + '0'], b[v + '0']),
          hi = Math.min(a[v + '1'], b[v + '1']);
        if (hi - lo < 0.3) continue;
        const mid = (a[u + '1'] + b[u + '0']) / 2;
        // 가구가 사이를 채우면 두 물건만 재서 빈틈으로 소개하지 않는다.
        if (
          items.some(
            (i) =>
              i !== a &&
              i !== b &&
              i.roomId === a.roomId &&
              i.h >= 0.2 &&
              i[u + '1'] > a[u + '1'] &&
              i[u + '0'] < b[u + '0'] &&
              i[v + '1'] > lo &&
              i[v + '0'] < hi,
          )
        )
          continue;
        const cm = Math.round(gap * 10000) / 100;
        pairs.push({ a, b, u, v, lo, hi, mid, cm });
      }
    }
  return pairs;
}

export function gapStart(world, heightCm, avatar, target) {
  let best = null;
  for (const { a, b, u, v, lo, hi, mid, cm } of gapPairs(world.items)) {
    const gap = b[u + '0'] - a[u + '1'];
    if (target) {
      if (
        a.roomId !== target.roomId ||
        !((a.id === target.a && b.id === target.b) || (a.id === target.b && b.id === target.a))
      )
        continue;
    } else if (gap < 0.1 || gap > 0.9) continue;
    const room = world.rooms.find((r) => r.roomId === a.roomId);
    if (!room) continue;
    for (const sign of [1, -1]) {
      const yaw = v === 'z' ? (sign > 0 ? Math.PI : 0) : (-sign * Math.PI) / 2;
      const body = walkBody(heightCm, yaw, avatar);
      const pos = { [u]: mid, [v]: sign > 0 ? lo - 0.4 : hi + 0.4 };
      if (
        pos[v] < room[v + '0'] ||
        pos[v] > room[v + '1'] ||
        bodyBlocked(world, pos.x, pos.z, body) ||
        !turnBody(world, pos, body, heightCm, yaw + Math.PI / 2, avatar)
      )
        continue;
      // 몸을 옆으로 돌려 볼 만한 폭을 먼저 권한다.
      const score = (cm >= body.depth && cm < body.width ? 0 : 100) + Math.abs(cm - body.width);
      if (!best || score < best.score) best = { pos, yaw, cm, names: [a.name, b.name], score };
    }
  }
  return best;
}
