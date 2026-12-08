// 시작 구조. 좌표는 현관 쪽 왼쪽 위를 원점으로 한 실내 치수(cm)이고, 방 상자는 서로 겹치지 않는다.
// links는 문을 낼 방 쌍(문 폭 0.6~1.2m, offset은 공유 벽 가운데에서 옮길 거리 m), 나머지 맞닿은 벽은 막힌 벽이다.
// fixtures는 구조에 붙은 설비 초안이다. 사용자가 고르는 가구는 FURNITURE_OPTIONS에서 따로 놓는다.

const box = (x, y, w, d) => ({ x, y, w, d });
const room = (id, name, type, b) => ({ id, name, type, box: b });
// 현관문은 복도 쪽(위) 벽의 오른쪽 끝에 두고 바깥으로 연다. 왼쪽 벽에는 신발장을 붙인다.
const door = () => ({ wall: 'back', width: 0.8, align: 'end', flip: true });
const shoes = (x, y, d) => ({
  room: 'entry',
  type: 'shoe_cabinet',
  name: '신발장',
  box: box(x, y, 30, d),
  h: 110,
});

// 원룸형 행복주택: 현관 옆 욕실, 벽을 따라 놓인 일자형 주방, 거실·침실, 발코니가 한 줄로 이어진다.
function studio({ w, entryW, bathW, top, kitchen, living, balcony, balconyWindow }) {
  const entryX = w - bathW - entryW,
    livingY = top + kitchen;
  return {
    rooms: [
      room('living', '거실·침실', 'studio', box(0, livingY, w, living)),
      room('kitchen', '주방', 'kitchen', box(0, top, w - bathW, kitchen)),
      { ...room('entry', '현관', 'entry', box(entryX, 0, entryW, top)), entrance: door() },
      room('bathroom', '욕실', 'bathroom', box(w - bathW, 0, bathW, top + kitchen)),
      room('balcony', '발코니', 'studio', box(0, livingY + living, w, balcony)),
    ],
    links: [
      { rooms: ['living', 'kitchen'], width: 0.9, align: 'end' },
      { rooms: ['kitchen', 'entry'], width: 0.8, align: 'end' },
      { rooms: ['kitchen', 'bathroom'], width: 0.7 },
      { rooms: ['living', 'balcony'], width: 1.2 },
    ],
    fixtures: [
      {
        room: 'kitchen',
        type: 'kitchen_counter',
        name: '주방 조리대',
        box: box(0, top, 60, kitchen),
      },
      shoes(entryX, 0, Math.min(top - 10, 110)),
    ],
    windows: [{ room: 'balcony', wall: 'front', width: balconyWindow }],
  };
}

// LH 행복주택 주택형별 대표 구조. 2026-12-07 LH 청약플러스 행복주택 공고(부천·서울가좌·완주·과천 등)에
// 실린 공식 평면도의 치수선을 모아 정했다. 실제 단지·세대마다 폭, 욕실·주방 위치, 좌우 방향이 다르다.
export const LH_SOURCE = 'LH 행복주택 대표 구조 · 실제 세대와 다를 수 있음';
export const LH_PLANS = [
  {
    id: 'lh-14',
    size: 14,
    pyeong: '약 4.5평',
    layout: '원룸',
    ...studio({
      w: 340,
      entryW: 120,
      bathW: 140,
      top: 100,
      kitchen: 175,
      living: 220,
      balcony: 130,
      balconyWindow: 1.8,
    }),
  },
  {
    id: 'lh-16',
    size: 16,
    pyeong: '약 5평',
    layout: '원룸',
    ...studio({
      w: 340,
      entryW: 120,
      bathW: 160,
      top: 160,
      kitchen: 115,
      living: 285,
      balcony: 130,
      balconyWindow: 1.8,
    }),
  },
  {
    id: 'lh-21',
    size: 21,
    pyeong: '약 6.5평',
    layout: '원룸',
    ...studio({
      w: 350,
      entryW: 120,
      bathW: 160,
      top: 130,
      kitchen: 190,
      living: 320,
      balcony: 140,
      balconyWindow: 2,
    }),
  },
  {
    id: 'lh-26',
    size: 26,
    pyeong: '약 8평',
    layout: '원룸',
    ...studio({
      w: 380,
      entryW: 130,
      bathW: 160,
      top: 155,
      kitchen: 175,
      living: 420,
      balcony: 140,
      balconyWindow: 2.2,
    }),
  },
  {
    id: 'lh-29',
    size: 29,
    pyeong: '약 9평',
    layout: '거실 + 침실',
    rooms: [
      room('living', '거실', 'living', box(310, 270, 330, 290)),
      room('bedroom', '침실', 'bedroom', box(0, 270, 310, 290)),
      room('kitchen', '주방·식당', 'kitchen', box(200, 110, 440, 160)),
      { ...room('entry', '현관', 'entry', box(220, 0, 140, 110)), entrance: door() },
      room('bathroom', '욕실', 'bathroom', box(0, 110, 200, 160)),
      room('balcony', '발코니', 'studio', box(0, 560, 640, 140)),
    ],
    links: [
      { rooms: ['living', 'kitchen'], width: 1.2 },
      { rooms: ['kitchen', 'entry'], width: 0.8, align: 'end' },
      { rooms: ['kitchen', 'bathroom'], width: 0.7 },
      { rooms: ['living', 'bedroom'], width: 0.8 },
      { rooms: ['living', 'balcony'], width: 1.2 },
    ],
    fixtures: [
      {
        room: 'kitchen',
        type: 'kitchen_counter',
        name: '주방 조리대',
        box: box(400, 110, 240, 60),
      },
      shoes(220, 0, 100),
    ],
    windows: [
      { room: 'balcony', wall: 'front', width: 2.4 },
      { room: 'bedroom', wall: 'left', width: 1.2 },
    ],
  },
  {
    id: 'lh-36',
    size: 36,
    pyeong: '약 11평',
    layout: '거실 + 침실',
    rooms: [
      room('living', '거실', 'living', box(300, 240, 340, 300)),
      room('bedroom', '침실', 'bedroom', box(0, 240, 300, 300)),
      room('kitchen', '주방·식당', 'kitchen', box(300, 0, 340, 240)),
      { ...room('entry', '현관·복도', 'entry', box(160, 0, 140, 240)), entrance: door() },
      room('bathroom', '욕실', 'bathroom', box(0, 20, 160, 220)),
      room('balcony', '발코니', 'studio', box(0, 540, 640, 140)),
    ],
    links: [
      { rooms: ['living', 'kitchen'], width: 1.2 },
      { rooms: ['kitchen', 'entry'], width: 0.9, align: 'end' },
      { rooms: ['entry', 'bathroom'], width: 0.7, align: 'end' },
      { rooms: ['entry', 'bedroom'], width: 0.8 },
      { rooms: ['living', 'balcony'], width: 1.2 },
    ],
    fixtures: [
      {
        room: 'kitchen',
        type: 'kitchen_counter',
        name: '주방 조리대',
        box: box(400, 0, 240, 60),
      },
      shoes(160, 0, 100),
    ],
    windows: [
      { room: 'balcony', wall: 'front', width: 2.6 },
      { room: 'bedroom', wall: 'left', width: 1.2 },
    ],
  },
  {
    id: 'lh-44',
    size: 44,
    pyeong: '약 13평',
    layout: '거실 + 침실 2개',
    rooms: [
      room('living', '거실', 'living', box(290, 460, 330, 320)),
      room('bedroom', '침실 1', 'bedroom', box(0, 460, 290, 320)),
      room('bedroom2', '침실 2', 'bedroom', box(0, 0, 280, 260)),
      room('kitchen', '주방·식당', 'kitchen', box(280, 140, 340, 320)),
      { ...room('entry', '현관', 'entry', box(280, 0, 150, 140)), entrance: door() },
      room('bathroom', '욕실', 'bathroom', box(80, 260, 200, 200)),
      room('balcony', '발코니', 'studio', box(0, 780, 620, 140)),
    ],
    links: [
      { rooms: ['living', 'kitchen'], width: 1.2 },
      { rooms: ['kitchen', 'entry'], width: 0.9, align: 'end' },
      { rooms: ['kitchen', 'bathroom'], width: 0.7 },
      { rooms: ['kitchen', 'bedroom2'], width: 0.8 },
      { rooms: ['living', 'bedroom'], width: 0.8 },
      { rooms: ['living', 'balcony'], width: 1.2 },
    ],
    fixtures: [
      {
        room: 'kitchen',
        type: 'kitchen_counter',
        name: '주방 조리대',
        box: box(560, 160, 60, 240),
      },
      shoes(280, 0, 110),
    ],
    windows: [
      { room: 'balcony', wall: 'front', width: 2.6 },
      { room: 'bedroom', wall: 'left', width: 1.2 },
      { room: 'bedroom2', wall: 'back', width: 1.2 },
    ],
  },
];

// 처음부터 만들기의 방 개수 선택. 실제 집이 아니라 바로 고쳐 쓸 기본 배치다.
export const ROOMS_SOURCE = '처음부터 만들기 기본 크기';
const entry = (x, y) => ({
  ...room('entry', '현관', 'entry', box(x, y, 140, 160)),
  entrance: door(),
});
export const ROOM_COUNT_PLANS = [
  {
    id: 'rooms-0',
    label: '원룸',
    rooms: [
      room('living', '원룸', 'studio', box(0, 160, 400, 400)),
      room('kitchen', '주방', 'kitchen', box(0, 0, 260, 160)),
      entry(260, 0),
      room('bathroom', '욕실', 'bathroom', box(400, 160, 160, 200)),
    ],
    links: [
      { rooms: ['living', 'kitchen'], width: 0.9 },
      { rooms: ['kitchen', 'entry'], width: 0.8, align: 'end' },
      { rooms: ['living', 'bathroom'], width: 0.7 },
    ],
  },
  {
    id: 'rooms-1',
    label: '방 1개 + 거실',
    rooms: [
      room('living', '거실', 'living', box(300, 160, 360, 380)),
      room('bedroom', '침실', 'bedroom', box(0, 160, 300, 380)),
      room('kitchen', '주방', 'kitchen', box(300, 0, 220, 160)),
      entry(520, 0),
      room('bathroom', '욕실', 'bathroom', box(100, 0, 200, 160)),
    ],
    links: [
      { rooms: ['living', 'bedroom'], width: 0.8 },
      { rooms: ['living', 'kitchen'], width: 1.2 },
      { rooms: ['kitchen', 'entry'], width: 0.8, align: 'end' },
      { rooms: ['kitchen', 'bathroom'], width: 0.7 },
    ],
  },
  {
    id: 'rooms-2',
    label: '방 2개 + 거실',
    rooms: [
      room('living', '거실', 'living', box(300, 160, 380, 400)),
      room('bedroom', '침실 1', 'bedroom', box(0, 160, 300, 400)),
      room('bedroom2', '침실 2', 'bedroom', box(680, 160, 290, 400)),
      room('kitchen', '주방', 'kitchen', box(300, 0, 240, 160)),
      entry(540, 0),
      room('bathroom', '욕실', 'bathroom', box(100, 0, 200, 160)),
    ],
    links: [
      { rooms: ['living', 'bedroom'], width: 0.8 },
      { rooms: ['living', 'bedroom2'], width: 0.8 },
      { rooms: ['living', 'kitchen'], width: 1.2 },
      { rooms: ['kitchen', 'entry'], width: 0.8, align: 'end' },
      { rooms: ['kitchen', 'bathroom'], width: 0.7 },
    ],
  },
  {
    id: 'rooms-3',
    label: '방 3개 + 거실',
    rooms: [
      room('living', '거실', 'living', box(300, 160, 400, 420)),
      room('bedroom', '침실 1', 'bedroom', box(0, 160, 300, 420)),
      room('bedroom2', '침실 2', 'bedroom', box(700, 160, 290, 420)),
      room('bedroom3', '침실 3', 'bedroom', box(300, 580, 300, 300)),
      room('kitchen', '주방', 'kitchen', box(300, 0, 260, 160)),
      entry(560, 0),
      room('bathroom', '욕실', 'bathroom', box(100, 0, 200, 160)),
    ],
    links: [
      { rooms: ['living', 'bedroom'], width: 0.8 },
      { rooms: ['living', 'bedroom2'], width: 0.8 },
      { rooms: ['living', 'kitchen'], width: 1.2 },
      { rooms: ['kitchen', 'entry'], width: 0.8, align: 'end' },
      { rooms: ['kitchen', 'bathroom'], width: 0.7 },
      { rooms: ['living', 'bedroom3'], width: 0.8 },
    ],
  },
];

// 시작할 때 고르는 가구. 크기는 흔히 파는 제품 치수의 초안이고 놓은 뒤 바로 고친다.
export const FURNITURE_OPTIONS = [
  { id: 'bed-single', type: 'bed', name: '싱글 침대', dims: [100, 45, 200], room: 'bed' },
  { id: 'bed-super', type: 'bed', name: '슈퍼싱글 침대', dims: [110, 45, 200], room: 'bed' },
  { id: 'bed-queen', type: 'bed', name: '퀸 침대', dims: [150, 45, 200], room: 'bed' },
  { id: 'desk', type: 'desk', name: '책상', dims: [120, 74, 60], room: 'bed' },
  { id: 'chair', type: 'chair', name: '의자', dims: [50, 85, 50], room: 'bed' },
  { id: 'wardrobe', type: 'wardrobe', name: '옷장', dims: [100, 200, 60], room: 'bed' },
  { id: 'dresser', type: 'dresser', name: '서랍장', dims: [80, 90, 45], room: 'bed' },
  { id: 'shelf', type: 'shelf', name: '책장', dims: [80, 180, 30], room: 'bed' },
  { id: 'sofa', type: 'sofa', name: '2인 소파', dims: [160, 80, 85], room: 'living' },
  { id: 'dining', type: 'dining', name: '2인 식탁', dims: [80, 75, 80], room: 'kitchen' },
  { id: 'fridge', type: 'fridge', name: '냉장고', dims: [70, 180, 70], room: 'kitchen' },
  { id: 'washer', type: 'washer', name: '세탁기', dims: [60, 85, 60], room: 'balcony' },
];
// 집 옵션: 세대에 원래 붙어 있는 가전·수납. 무엇을 주는지는 단지·세대마다 달라 확인을 맡긴다.
// 2026-12-08에 읽은 LH 행복주택 표준 입주자 모집공고문에는 세대별 제공 품목이 적혀 있지 않았다.
export const HOME_OPTION_NOTE = '집 옵션은 단지·세대마다 달라요. 공고문이나 현장에서 확인하세요.';
export const HOME_OPTIONS = [
  { id: 'opt-fridge', type: 'fridge', name: '냉장고', dims: [60, 180, 65], room: 'kitchen' },
  { id: 'opt-washer', type: 'washer', name: '세탁기', dims: [60, 85, 60], room: 'balcony' },
  { id: 'opt-wardrobe', type: 'wardrobe', name: '붙박이장', dims: [120, 220, 60], room: 'bed' },
  {
    id: 'opt-microwave',
    type: 'microwave_stand',
    name: '렌지대',
    dims: [60, 120, 40],
    room: 'kitchen',
  },
].map((o) => ({ ...o, origin: 'home' }));
// 같은 칸에서는 하나만 고른다(침대 셋 중 하나, 집 옵션 냉장고·세탁기와 가져갈 냉장고·세탁기 중 하나).
export const FURNITURE_GROUPS = {
  bed: ['bed-single', 'bed-super', 'bed-queen'],
  fridge: ['fridge', 'opt-fridge'],
  washer: ['washer', 'opt-washer'],
};
export const pickById = (id) =>
  FURNITURE_OPTIONS.find((o) => o.id === id) ||
  HOME_OPTIONS.find((o) => o.id === id) ||
  SET_ONLY.find((o) => o.id === id);
// 세트에만 쓰는 가구. 크기는 흔한 제품 치수의 초안이다.
const SET_ONLY = [
  {
    id: 'office-chair',
    type: 'office_chair',
    name: '사무용 의자',
    dims: [65, 110, 65],
    room: 'bed',
  },
  { id: 'lamp', type: 'lamp', name: '스탠드조명', dims: [40, 160, 40], room: 'living' },
  { id: 'rug', type: 'rug', name: '러그', dims: [160, 1, 230], room: 'living' },
  { id: 'plant', type: 'plant', name: '화분', dims: [40, 100, 40], room: 'living' },
  { id: 'mirror', type: 'mirror', name: '전신거울', dims: [60, 170, 40], room: 'bed' },
];
// 작업실의 '가구 고르기'에서 한 번에 넣는 묶음.
export const FURNITURE_SETS = [
  { id: 'home', name: '집 옵션', items: HOME_OPTIONS.map((o) => o.id) },
  { id: 'basic', name: '자취 기본', items: ['bed-single', 'desk', 'chair', 'wardrobe'] },
  { id: 'work', name: '재택', items: ['desk', 'office-chair', 'shelf', 'lamp'] },
  { id: 'decor', name: '꾸밈 소품', items: ['rug', 'lamp', 'plant', 'mirror'] },
];
export const setPicks = (id) =>
  (FURNITURE_SETS.find((s) => s.id === id)?.items || []).map(pickById).filter(Boolean);

// 좌우 반전. 같은 단지에도 거울 대칭 세대가 많다. 가로로 맞닿은 벽(위·아래)의 문 위치는 반대쪽 끝으로 옮긴다.
const FLIP_ALIGN = { start: 'end', end: 'start' };
export function mirrorPlan(plan) {
  const width = Math.max(...plan.rooms.map((r) => r.box.x + r.box.w));
  const flipBox = (b) => ({ ...b, x: width - b.x - b.w });
  const byId = Object.fromEntries(plan.rooms.map((r) => [r.id, r.box]));
  const sideBySide = (a, b) => a.x + a.w === b.x || b.x + b.w === a.x;
  const flipDoor = (door, horizontal) =>
    !door || !horizontal
      ? door
      : {
          ...door,
          ...(door.align ? { align: FLIP_ALIGN[door.align] } : {}),
          ...(door.offset !== undefined ? { offset: -door.offset } : {}),
        };
  return {
    ...plan,
    mirrored: !plan.mirrored,
    rooms: plan.rooms.map((r) => ({
      ...r,
      box: flipBox(r.box),
      ...(r.entrance
        ? { entrance: flipDoor(r.entrance, ['back', 'front'].includes(r.entrance.wall)) }
        : {}),
    })),
    links: plan.links.map((l) => flipDoor(l, !sideBySide(byId[l.rooms[0]], byId[l.rooms[1]]))),
    fixtures: (plan.fixtures || []).map((f) => ({ ...f, box: flipBox(f.box) })),
    windows: (plan.windows || []).map((w) => ({
      ...w,
      wall: w.wall === 'left' ? 'right' : w.wall === 'right' ? 'left' : w.wall,
    })),
  };
}
