import { footprint, makeItem } from '../data.js';
import { TYPES } from '../catalog.js';
import { sanitizeItem } from './ops.js';
import { addHousingItem, housingRoom, placementIssue } from './housing-layout.js';
import { NOTE_FURNITURE, furnitureMeasure } from './housing-furniture-notes.js';

export function fitLink(notes) {
  const sizes = new URLSearchParams(
    notes.map(({ type, width, depth }) => [type, width + 'x' + depth]),
  );
  return '?tool=furniture-fit#' + sizes;
}

export function readFitLink(hash) {
  const sizes = new URLSearchParams(hash.replace(/^#/, ''));
  const notes = [];
  for (const { type } of NOTE_FURNITURE) {
    const values = sizes.getAll(type);
    if (!values.length) continue;
    const axes = values[0].split('x').map(furnitureMeasure);
    if (values.length !== 1 || axes.length !== 2 || axes.includes(null))
      return { error: '링크의 가구 치수를 읽지 못했어요. 입력칸에서 치수를 확인해 주세요.' };
    notes.push({ type, width: axes[0], depth: axes[1] });
  }
  return notes.length ? { notes } : null;
}

// 시험 배치는 선택한 침대·책상 각 하나만 다룬다. 위치는 실제 도면 편집기와 같은 m 좌표다.
export function readFitInputs(draft) {
  const notes = [];
  const errors = {};
  for (const { type } of NOTE_FURNITURE) {
    const raw = draft[type] || {};
    if (['width', 'depth'].every((k) => String(raw[k] ?? '').trim() === '')) continue;
    const width = furnitureMeasure(raw.width),
      depth = furnitureMeasure(raw.depth);
    for (const [field, value] of Object.entries({ width, depth })) {
      if (value === null)
        errors[type + '-' + field] = '1~1500cm 사이로 소수 첫째 자리까지 입력해 주세요.';
    }
    if (width !== null && depth !== null) notes.push({ type, width, depth });
  }
  if (!notes.length && !Object.keys(errors).length)
    errors['bed-width'] = '비교할 침대나 책상의 가로와 깊이를 입력해 주세요.';
  return { notes, errors };
}

function* spots(plan, context, placed, note) {
  const { room, obstacles } = context;
  const item = { id: 'trial-' + note.type, type: note.type, dims: [note.width, 0, note.depth] };
  for (const angle of note.width === note.depth ? [0] : [0, 90]) {
    const size = footprint({ ...item, angle });
    const maxX = (room.w - size.w) / 2,
      maxZ = (room.d - size.d) / 2;
    if (maxX < -0.000001 || maxZ < -0.000001) continue;
    const xs = new Set([-maxX, maxX, 0]),
      zs = new Set([-maxZ, maxZ, 0]);
    for (const fixed of [...obstacles, ...placed]) {
      const other = footprint(fixed);
      xs.add(fixed.x - (size.w + other.w) / 2).add(fixed.x + (size.w + other.w) / 2);
      zs.add(fixed.z - (size.d + other.d) / 2).add(fixed.z + (size.d + other.d) / 2);
    }
    for (const x of xs)
      for (const z of zs) {
        if (Math.abs(x) > maxX + 0.000001 || Math.abs(z) > maxZ + 0.000001) continue;
        const candidate = { ...item, angle, x, z };
        if (!placementIssue(plan, placed, candidate)) yield candidate;
      }
  }
}

export function trialFurnitureFit(plan, notes) {
  const context = housingRoom(plan);
  if (
    notes.length > 2 ||
    new Set(notes.map((note) => note.type)).size !== notes.length ||
    notes.some(
      (n) =>
        !NOTE_FURNITURE.some((k) => k.type === n.type) ||
        furnitureMeasure(n.width) !== n.width ||
        furnitureMeasure(n.depth) !== n.depth,
    )
  )
    throw Error('시험 배치 가구 치수를 확인하세요.');
  const singles = notes.map((note) => spots(plan, context, [], note).next().value).filter(Boolean);
  if (notes.length !== 2 || singles.length < 2) return { items: singles, soloItems: singles };
  // 먼저 놓는 물체와 회전 방향을 바꾼다. 가운데에만 놓아 옆의 좁은 자리를 놓치지 않는다.
  for (const [first, second] of [notes, [notes[1], notes[0]]]) {
    for (const a of spots(plan, context, [], first)) {
      const b = spots(plan, context, [a], second).next().value;
      if (b) return { items: [a, b], soloItems: singles };
    }
  }
  return { items: [singles[0]], soloItems: singles };
}

// 시험 배치의 좌표를 편집기 가구로 바꾼다. 치수 출처는 넘겨받은 값을 쓴다.
function trialItem(plan, placed, trial, source) {
  const starter = makeItem(trial.type);
  const item = sanitizeItem({
    ...starter,
    name: TYPES[trial.type].name,
    dims: [trial.dims[0], starter.dims[1], trial.dims[2]],
    sources: source?.sources || ['배치 입력값', starter.sources[1], '배치 입력값'],
    color: source?.color || starter.color,
    x: trial.x,
    z: trial.z,
    angle: trial.angle,
  });
  return placementIssue(plan, placed, item) ? null : item;
}

// 다른 주택형에 놓은 가구나 저장한 치수를 이 주택형에 같은 치수로 놓는다. 위치는 이 도면에서 새로 찾는다.
// 침대·책상 둘뿐이면 비교 화면과 같은 탐색으로 함께 놓을 자리를 먼저 찾고, 나머지는 큰 것부터 하나씩 놓는다.
// 자리가 없는 가구는 놓지 않고 missed로 돌려준다(잘라 맞추지 않는다).
export function carryHousingItems(plan, items, sources) {
  const placed = [...items],
    missed = [];
  const rest = [...sources];
  const pair = rest.filter((s) => NOTE_FURNITURE.some((n) => n.type === s.type));
  if (
    !items.length &&
    pair.length === rest.length &&
    pair.length <= 2 &&
    new Set(pair.map((s) => s.type)).size === pair.length &&
    pair.every(
      (s) => furnitureMeasure(s.width) === s.width && furnitureMeasure(s.depth) === s.depth,
    )
  ) {
    const trial = trialFurnitureFit(
      plan,
      pair.map(({ type, width, depth }) => ({ type, width, depth })),
    );
    if (trial.items.length === pair.length) {
      for (const t of trial.items) {
        const item = trialItem(
          plan,
          placed,
          t,
          pair.find((s) => s.type === t.type),
        );
        if (item) placed.push(item);
      }
      if (placed.length === pair.length) return { items: placed, missed };
      placed.length = 0;
    }
  }
  rest.sort((a, b) => b.width * b.depth - a.width * a.depth);
  for (const s of rest) {
    try {
      const item = addHousingItem(plan, placed, s.type, s.width, s.depth);
      placed.push({
        ...item,
        ...(s.color ? { color: s.color } : {}),
        ...(s.sources ? { sources: s.sources } : {}),
      });
    } catch {
      missed.push(s);
    }
  }
  return { items: placed.slice(items.length), missed };
}

// 비교 결과의 좌표를 그대로 편집기 가구로 옮긴다(배치 링크에 담을 때 쓴다).
export function trialLayout(plan, trialItems) {
  const placed = [];
  for (const t of trialItems) {
    const item = trialItem(plan, placed, t);
    if (item) placed.push(item);
  }
  return placed;
}
