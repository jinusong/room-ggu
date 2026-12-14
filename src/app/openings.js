// Read-only opening checks. Coordinates are metres in the house plan.
// Sweeps advance by at most 4 mm at the moving edge; a 4 mm proximity band
// prevents narrow obstacles from falling between samples. Results are estimates.
import { houseLayout } from '../house-geometry.js';
import { doorLinks, doorSwing } from '../floorplan.js';

const DRAWERS = new Set(['dresser', 'drawer_unit', 'file_cabinet']);
const HINGED = new Set([
  'wardrobe',
  'cabinet',
  'shoe_cabinet',
  'bath_cabinet',
  'side',
  'tvstand',
  'kitchen_counter',
  'sink',
  'cooktop',
  'tall_cabinet',
  'cupboard',
  'display_cabinet',
  'microwave_stand',
  'fridge',
  'wine_cellar',
]);
const STEP = 0.004;
const EPS = 1e-9;
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function openingPoint(item, position, x, z) {
  const a = ((item.angle || 0) * Math.PI) / 180;
  return [
    position.x + item.x + x * Math.cos(a) + z * Math.sin(a),
    position.z + item.z - x * Math.sin(a) + z * Math.cos(a),
  ];
}

export function openingFootprint(item, position = { x: 0, z: 0 }) {
  const w = item.dims[0] / 200,
    d = item.dims[2] / 200;
  return [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ].map(([x, z]) => openingPoint(item, position, x, z));
}

export function openingScene(state, roomId = state.roomId) {
  const layout = houseLayout(state, { full: true });
  const room = layout.rooms.find((r) => r.roomId === roomId);
  if (!room) return { ...layout, targets: [], items: [], room: null };
  const items = layout.rooms.flatMap((r) =>
    r.items.map((item) => ({
      id: item.id,
      roomId: r.roomId,
      item,
      name: item.name,
      polygon: openingFootprint(item, r.position),
    })),
  );
  const targets = doorLinks(layout.rooms, state.floorplan).flatMap((link) => {
    if (link.closed || !link.opening || link.opening.open || !link.ids.includes(roomId)) return [];
    const other = link.names[link.ids[0] === roomId ? 1 : 0];
    return [
      {
        id: `door:${[...link.ids].sort().join(':')}`,
        kind: 'door',
        name: `${other} 쪽 문`,
        opening: link.opening,
        max: 90,
        unit: '°',
      },
    ];
  });
  for (const item of room.items) {
    const kind = DRAWERS.has(item.type) ? 'drawer' : HINGED.has(item.type) ? 'hinged' : null;
    if (!kind) continue;
    const width = item.dims[0] / 100;
    // Match the panel count in the furniture model; only one panel is tested.
    const panels = ['tall_cabinet', 'cupboard'].includes(item.type)
      ? width > 0.7
        ? 2
        : 1
      : item.type === 'microwave_stand' || ['fridge', 'wine_cellar'].includes(item.type)
        ? 1
        : width > 1.3
          ? 3
          : width > 0.5
            ? 2
            : 1;
    targets.push({
      id: `item:${item.id}`,
      kind,
      name: item.name,
      item,
      position: room.position,
      panels,
      leafWidth: width / panels,
      max: kind === 'drawer' ? item.dims[2] * 0.8 : 90,
      unit: kind === 'drawer' ? 'cm' : '°',
    });
  }
  const walls = layout.walls
    .filter((w) => (w.bottom || 0) < 0.1)
    .map((w) => ({
      name: '벽',
      wall: true,
      segment:
        w.axis === 'x'
          ? [
              [w.at, w.start],
              [w.at, w.end],
            ]
          : [
              [w.start, w.at],
              [w.end, w.at],
            ],
    }));
  return { ...layout, room, items, walls, targets };
}

export function openingPose(target, progress, options = {}) {
  const fraction = clamp(Number(progress) || 0, 0, 100) / 100;
  if (target.kind === 'drawer') {
    const { item, position } = target;
    const w = (item.dims[0] / 100) * 0.94,
      d = item.dims[2] / 100;
    const travel = (target.max / 100) * fraction;
    const polygon = [
      [-w / 2, d / 2 - d * 0.8 + travel],
      [w / 2, d / 2 - d * 0.8 + travel],
      [w / 2, d / 2 + travel],
      [-w / 2, d / 2 + travel],
    ].map(([x, z]) => openingPoint(item, position, x, z));
    return { polygon, amount: target.max * fraction };
  }
  let hinge, along, leaf, width;
  if (target.kind === 'door') {
    ({ hinge, along, leaf } = doorSwing(target.opening));
    if (options.reverse) leaf = mul(leaf, -1);
    width = target.opening.width;
  } else {
    const { item, position, panels } = target;
    width = target.leafWidth;
    const index = clamp(Number(options.panel) || 0, 0, panels - 1);
    const right = options.hinge === 'right';
    const x = -item.dims[0] / 200 + width * index + (right ? width : 0);
    hinge = openingPoint(item, position, x, item.dims[2] / 200);
    along = sub(openingPoint(item, position, x + (right ? -1 : 1), item.dims[2] / 200), hinge);
    leaf = sub(openingPoint(item, position, x, item.dims[2] / 200 + 1), hinge);
  }
  const angle = (fraction * Math.PI) / 2;
  const direction = add(mul(along, Math.cos(angle)), mul(leaf, Math.sin(angle)));
  const tip = add(hinge, mul(direction, width));
  // Leave 1 cm at the hinge/jamb out of the line model.
  const segment = [
    add(hinge, mul(direction, Math.min(0.01, width / 4))),
    add(hinge, mul(direction, Math.max(width / 2, width - 0.01))),
  ];
  return { hinge, tip, segment, width, along, leaf, amount: 90 * fraction };
}

const edges = (polygon) => polygon.map((p, i) => [p, polygon[(i + 1) % polygon.length]]);
function pointInPolygon(p, polygon) {
  const signs = edges(polygon).map(([a, b]) => cross(sub(b, a), sub(p, a)));
  return signs.every((n) => n >= -EPS) || signs.every((n) => n <= EPS);
}
function pointSegmentDistance(p, [a, b]) {
  const d = sub(b, a),
    len = d[0] ** 2 + d[1] ** 2;
  const t = len ? clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / len, 0, 1) : 0;
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}
function segmentDistance(a, b) {
  const d = sub(a[1], a[0]),
    e = sub(b[1], b[0]);
  const determinant = cross(d, e);
  if (Math.abs(determinant) > EPS) {
    const t = cross(sub(b[0], a[0]), e) / determinant;
    const u = cross(sub(b[0], a[0]), d) / determinant;
    if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) return 0;
  }
  return Math.min(
    ...a.map((p) => pointSegmentDistance(p, b)),
    ...b.map((p) => pointSegmentDistance(p, a)),
  );
}
function collides(pose, obstacle) {
  const a = pose.polygon ? edges(pose.polygon) : [pose.segment];
  const b = obstacle.polygon ? edges(obstacle.polygon) : [obstacle.segment];
  if (obstacle.polygon && a.some(([p]) => pointInPolygon(p, obstacle.polygon))) return true;
  if (pose.polygon && b.some(([p]) => pointInPolygon(p, pose.polygon))) return true;
  // A hinge on a wall stays near that wall throughout a legitimate swing.
  // Inflating that contact would stop a 90° swing at about 66°. For a
  // hinge-connected obstacle use actual line intersection, not the sweep band.
  const hingeContact =
    pose.hinge &&
    (b.some((edge) => pointSegmentDistance(pose.hinge, edge) <= EPS) ||
      (obstacle.polygon && pointInPolygon(pose.hinge, obstacle.polygon)));
  const band = hingeContact ? EPS : STEP + EPS;
  return a.some((e) => b.some((f) => segmentDistance(e, f) <= band));
}

export function openingLimit(scene, target, options = {}) {
  const closed = openingPose(target, 0, options);
  const reach = target.kind === 'drawer' ? target.max / 100 : (closed.width * Math.PI) / 2;
  const steps = Math.max(1, Math.ceil(reach / STEP), target.kind === 'drawer' ? 1 : 360);
  const moving = target.kind === 'drawer' ? closed.polygon : [closed.hinge];
  const radius = target.kind === 'drawer' ? target.max / 100 + STEP : closed.width + STEP;
  const xs = moving.map((p) => p[0]),
    zs = moving.map((p) => p[1]);
  const near = (points) =>
    points.some(
      (p) =>
        p[0] >= Math.min(...xs) - radius &&
        p[0] <= Math.max(...xs) + radius &&
        p[1] >= Math.min(...zs) - radius &&
        p[1] <= Math.max(...zs) + radius,
    ) ||
    // A long wall or large footprint may cover the whole sweep without a vertex inside it.
    (Math.min(...points.map((p) => p[0])) <= Math.max(...xs) + radius &&
      Math.max(...points.map((p) => p[0])) >= Math.min(...xs) - radius &&
      Math.min(...points.map((p) => p[1])) <= Math.max(...zs) + radius &&
      Math.max(...points.map((p) => p[1])) >= Math.min(...zs) - radius);
  const obstacles = [
    ...scene.items.filter((o) => o.id !== target.item?.id && o.item.dims[1] >= 5),
    ...scene.walls,
  ].filter((o) => near(o.polygon || o.segment));
  for (let i = 0; i <= steps; i++) {
    const progress = (i * 100) / steps;
    const obstacle = obstacles.find((o) => collides(openingPose(target, progress, options), o));
    if (obstacle)
      return {
        progress,
        safeProgress: Math.max(0, ((i - 1) * 100) / steps),
        amount: (progress * target.max) / 100,
        obstacle,
      };
  }
  return null;
}

export function openingSimulation(scene, target, progress, options = {}) {
  const limit = openingLimit(scene, target, options);
  const requested = clamp(Number(progress) || 0, 0, 100);
  const blocked = !!limit && requested >= limit.progress;
  const actual = blocked ? limit.safeProgress : requested;
  return { limit, blocked, requested, actual, pose: openingPose(target, actual, options) };
}
