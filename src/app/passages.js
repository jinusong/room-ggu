import { gapPairs, walkBody } from './walk-body.js';

export const fitLabel = { front: '정면 통과', side: '옆걸음만', blocked: '통과 어려움' };
// 틈의 단면만 비교한다. 실제로 모형이 설 수 있는 위치는 gapStart에서 따로 찾는다.
export function passageFit(cm, { width, depth }) {
  const kind = cm >= width ? 'front' : cm >= depth ? 'side' : 'blocked';
  return { kind, label: fitLabel[kind] };
}

export function gapTarget(gap) {
  return { roomId: gap.a.roomId, a: gap.a.id, b: gap.b.id };
}

export function gapLabel(gap) {
  return [gap.a.name, gap.b.name].join(' · ');
}

// 러그를 빼고 가구가 바닥에서 차지한 면적을 합친다. 벽 밖과 겹친 부분은 중복해서 빼지 않는다.
export function clearArea(room, items) {
  const boxes = items.filter((i) => i.h >= 0.2);
  const cuts = [room.x0, room.x1, ...boxes.flatMap((i) => [i.x0, i.x1])]
    .filter((x) => x >= room.x0 && x <= room.x1)
    .sort((a, b) => a - b);
  let area = 0;
  for (let i = 1; i < cuts.length; i++) {
    const left = cuts[i - 1],
      right = cuts[i];
    if (right === left) continue;
    let end = room.z0;
    for (const box of boxes
      .filter((b) => b.x0 < right && b.x1 > left)
      .sort((a, b) => a.z0 - b.z0)) {
      area += (right - left) * Math.max(0, Math.min(room.z1, box.z0) - end);
      end = Math.max(end, box.z1);
    }
    area += (right - left) * Math.max(0, room.z1 - end);
  }
  return Math.round(area * 100) / 100;
}

export function passagePlan(world, roomId, avatar) {
  const room = world.rooms.find((r) => r.roomId === roomId);
  const items = world.items.filter((item) => item.roomId === roomId);
  const body = walkBody(avatar.height, 0, avatar);
  const gaps = gapPairs(items)
    .map((g) => ({ ...g, ...passageFit(g.cm, body) }))
    .sort((a, b) => a.cm - b.cm);
  return { room, items, body, gaps, area: clearArea(room, items) };
}

// 새 구조에서는 ID가 달라진다. 같은 이름·종류의 가구가 양쪽에 하나씩일 때만 비교한다.
export function matchPassage(from, to, gap) {
  if (!gap) return null;
  function counterpart(item) {
    const exact = to.items.find((i) => i.id === item.id && i.item.type === item.item.type);
    if (exact) return exact;
    const same = (i) => i.name === item.name && i.item.type === item.item.type;
    const matches = to.items.filter(same);
    if (matches.length === 1 && from.items.filter(same).length === 1) return matches[0];
  }
  const a = counterpart(gap.a),
    b = counterpart(gap.b);
  return to.gaps.find((g) => (g.a === a && g.b === b) || (g.a === b && g.b === a)) || null;
}

export function marginText(cm, size) {
  const delta = Math.round((cm - size) * 100) / 100;
  return delta === 0 ? '여유 없음' : Math.abs(delta) + 'cm ' + (delta > 0 ? '여유' : '부족');
}
