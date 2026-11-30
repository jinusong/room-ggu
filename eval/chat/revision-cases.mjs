// 사용자 말의 유지·정정 조건과 그때의 실제 도면 상태를 함께 확인한다.
export const revision = [
  {
    id: 'only-width',
    seed: 'beds',
    turns: [
      {
        text: '안방 침대 색이랑 높이는 그대로 두고 가로만 172cm로 바꿔줘',
        expect: { bed: ['main-bed', 172, 55, 210], kept: ['small-bed'], keptColor: 'main-bed' },
        model: { intent: 'furniture', action: 'none', furniture: 'bed' },
      },
      {
        text: '아니, 169cm로 해줘',
        expect: { bed: ['main-bed', 169, 55, 210], kept: ['small-bed'], keptColor: 'main-bed' },
        model: { intent: 'furniture', action: 'none' },
      },
    ],
  },
  {
    id: 'preserve-numbered-width',
    seed: 'beds',
    turns: [
      {
        text: '작은방 침대 가로 140cm는 그대로 두고 높이만 62cm로 바꿔줘',
        expect: { bed: ['small-bed', 140, 62, 210], kept: ['main-bed'], active: 'small' },
        model: { intent: 'furniture', action: 'none', furniture: 'bed' },
      },
      {
        text: '아니, 59로 해줘',
        expect: { bed: ['small-bed', 140, 59, 210], kept: ['main-bed'], active: 'small' },
        model: { intent: 'furniture', action: 'none' },
      },
    ],
  },
  {
    id: 'ask-if-no-prior-axis',
    seed: 'beds',
    turns: [{ text: '아니 169cm로 해줘', expect: { unchanged: true, ask: '어느 치수|가로' } }],
  },
  {
    id: 'keep-existing-after-selection-change',
    seed: 'double',
    turns: [
      {
        select: 'main-bed',
        text: '이 침대 가로 165cm로 해줘',
        expect: { bed: ['main-bed', 165, 55, 210], kept: ['second-bed'] },
      },
      {
        select: 'second-bed',
        text: '아니 168로 해줘',
        expect: { unchanged: true, ask: '어느 치수|가로' },
      },
    ],
  },
  {
    id: 'no-delete',
    seed: 'sofa',
    turns: [
      {
        select: 'sofa',
        text: '소파는 삭제하지 마',
        expect: { unchanged: true, ask: '그대로|유지' },
        model: { intent: 'chat', action: 'none' },
      },
    ],
  },
  {
    id: 'no-rotate',
    seed: 'sofa',
    turns: [
      {
        select: 'sofa',
        text: '이 소파 회전하지 말아줘',
        expect: { unchanged: true, ask: '그대로|유지' },
        model: { intent: 'chat', action: 'none' },
      },
    ],
  },
  {
    id: 'keep-room-axis',
    seed: 'beds',
    turns: [
      {
        text: '안방 가로 5m는 유지하고 천장 높이만 2.8m로 높여줘',
        expect: { room: [5, 5, 2.8], kept: ['main-bed', 'small-bed'] },
        model: { intent: 'room', action: 'none' },
      },
      {
        text: '아냐 2.75로 해줘',
        expect: { room: [5, 5, 2.75], kept: ['main-bed', 'small-bed'] },
        model: { intent: 'room', action: 'none' },
      },
    ],
  },
];

export const revisionHoldout = [
  {
    id: 'preserve-and-revise-depth',
    seed: 'sofa',
    turns: [
      {
        text: '소파 폭은 1.8m 그대로, 깊이만 940mm로',
        expect: { bed: ['sofa', 180, 80, 94], keptColor: 'sofa' },
        model: { intent: 'furniture', action: 'none', furniture: 'sofa' },
      },
      {
        text: '앗, 910으로 해줘',
        expect: { bed: ['sofa', 180, 80, 91], keptColor: 'sofa' },
        model: { intent: 'furniture', action: 'none' },
      },
    ],
  },
  {
    id: 'keep-other-room',
    seed: 'beds',
    turns: [
      {
        text: '작은방은 그대로 두고 안방 천장만 280cm로 맞춰주라',
        expect: { room: [5, 5, 2.8], active: 'main', kept: ['small-bed', 'main-bed'] },
        model: { intent: 'room', action: 'none' },
      },
    ],
  },
  {
    id: 'keep-furniture-with-undo-still-available',
    seed: 'sofa',
    turns: [
      {
        text: '소파 높이 83cm로 바꿔줘',
        expect: { bed: ['sofa', 180, 83, 85], keptColor: 'sofa' },
        model: { intent: 'furniture', action: 'none', furniture: 'sofa' },
      },
      {
        text: '그거 되돌리지 마',
        expect: { unchanged: true, ask: '그대로|유지' },
        model: { intent: 'chat', action: 'none' },
      },
      {
        text: '방금 바꾼 거 되돌려줘',
        expect: { bed: ['sofa', 180, 80, 85], keptColor: 'sofa' },
        model: { action: 'undo' },
      },
    ],
  },
];

// 앞 회차와 다른 표현 및 도면 조작을 섞어서 한 번 더 확인한다.
export const revisionExplore = [
  {
    id: 'leave-paint-alone',
    seed: 'sofa',
    turns: [
      {
        text: '소파 색은 네이비 그대로 두고 가로만 192cm로',
        expect: { bed: ['sofa', 192, 80, 85], keptColor: 'sofa' },
        model: { intent: 'furniture', action: 'none', color: 'none' },
      },
    ],
  },
  {
    id: 'edit-other-room-with-drafts',
    seed: 'beds',
    turns: [
      {
        text: '책상 하나랑 의자 두 개 추가해줘',
        expect: { draft: ['desk'], queue: ['chair', 'chair'] },
      },
      {
        text: '작은방 침대 깊이만 222cm로 해줘',
        expect: {
          active: 'small',
          bed: ['small-bed', 140, 55, 222],
          kept: ['main-bed'],
          keptDrafts: true,
        },
        model: { intent: 'furniture', action: 'none', furniture: 'bed' },
      },
    ],
  },
  {
    id: 'keep-first-number-out-of-edit',
    seed: 'beds',
    turns: [
      {
        text: '안방 침대 가로 175cm는 그대로 두고 깊이만 218cm로',
        expect: { bed: ['main-bed', 160, 55, 218], kept: ['small-bed'] },
        model: { intent: 'furniture', action: 'none', furniture: 'bed' },
      },
    ],
  },
  {
    id: 'narrow-after-two-axes',
    seed: 'sofa',
    turns: [
      {
        text: '소파 가로만 185cm, 높이는 78cm로 해줘',
        expect: { bed: ['sofa', 185, 78, 85] },
      },
      { text: '아니 182로 해줘', expect: { unchanged: true, ask: '어느 치수|가로' } },
    ],
  },
];
