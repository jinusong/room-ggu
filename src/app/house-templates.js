// 배치 연습용 가정 구조. 실제 단지 도면·전용면적 측정값이 아니다.
// 항목을 제거/추가하면 선택 목록에도 그대로 반영된다. 좌표는 왼쪽 위 기준(m).
const room = (name, type, x, z, w, d) => ({ name, type, x, z, w, d });
const templates = [
  {
    id: 'practice-16',
    area: 16,
    label: '아담한 원룸',
    rooms: [
      room('생활 공간', 'studio', 0, 0, 4, 2.5),
      room('욕실', 'bathroom', 0, 2.5, 2, 1.5),
      room('주방·현관', 'kitchen', 2, 2.5, 2, 1.5),
    ],
    links: [
      [0, 2],
      [1, 2],
    ],
  },
  {
    id: 'practice-21',
    area: 21,
    label: '여유 있는 원룸',
    rooms: [
      room('생활 공간', 'studio', 0, 0, 4.2, 3.5),
      room('욕실', 'bathroom', 0, 3.5, 1.8, 1.5),
      room('주방·현관', 'kitchen', 1.8, 3.5, 2.4, 1.5),
    ],
    links: [
      [0, 2],
      [1, 2],
    ],
  },
  {
    id: 'practice-26',
    area: 26,
    label: '침실 분리형',
    rooms: [
      room('거실', 'living', 2, 0, 3, 3.4),
      room('침실', 'bedroom', 0, 0, 2, 3.4),
      room('욕실', 'bathroom', 0, 3.4, 2, 1.8),
      room('주방·현관', 'kitchen', 2, 3.4, 3, 1.8),
    ],
    links: [
      [0, 1],
      [0, 3],
      [2, 3],
    ],
  },
  {
    id: 'practice-29',
    area: 29,
    label: '넓어진 침실형',
    rooms: [
      room('거실', 'living', 2.3, 0, 2.7, 4),
      room('침실', 'bedroom', 0, 0, 2.3, 4),
      room('욕실', 'bathroom', 0, 4, 2, 1.8),
      room('주방·현관', 'kitchen', 2, 4, 3, 1.8),
    ],
    links: [
      [0, 1],
      [0, 3],
      [2, 3],
    ],
  },
  {
    id: 'practice-36',
    area: 36,
    label: '거실 중심형',
    rooms: [
      room('거실', 'living', 2.7, 0, 3.3, 4.2),
      room('침실', 'bedroom', 0, 0, 2.7, 4.2),
      room('욕실', 'bathroom', 0, 4.2, 2, 1.8),
      room('주방·현관', 'kitchen', 2, 4.2, 4, 1.8),
    ],
    links: [
      [0, 1],
      [0, 3],
      [2, 3],
    ],
  },
  {
    id: 'practice-44',
    area: 44,
    label: '침실 두 개형',
    rooms: [
      room('거실', 'living', 2.7, 0, 2.6, 3.7),
      room('침실 1', 'bedroom', 0, 0, 2.7, 3.7),
      room('침실 2', 'bedroom', 5.3, 0, 2.7, 3.7),
      room('욕실', 'bathroom', 0, 3.7, 2, 1.8),
      room('주방·현관', 'kitchen', 2, 3.7, 6, 1.8),
    ],
    links: [
      [0, 1],
      [0, 2],
      [0, 4],
      [3, 4],
    ],
  },
];
// 주방의 오른쪽 일부를 현관으로 분리한다. 총 바닥 면적과 기존 공간 좌표를 보존한다.
export const HOUSE_TEMPLATES = templates.map((t) => {
  const index = t.rooms.findIndex((r) => r.name === '주방·현관');
  const kitchen = t.rooms[index],
    width = Math.min(1.2, kitchen.w - 1);
  const rooms = t.rooms.map((r, i) =>
    i === index ? { ...r, name: '주방', w: Number((r.w - width).toFixed(3)) } : r,
  );
  rooms.push(
    room(
      '현관',
      'entry',
      Number((kitchen.x + kitchen.w - width).toFixed(3)),
      kitchen.z,
      width,
      kitchen.d,
    ),
  );
  return { ...t, rooms, links: [...t.links, [index, rooms.length - 1]] };
});
export const TEMPLATE_SOURCE = '배치 연습용 템플릿 가정';
