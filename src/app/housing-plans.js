// 좌표와 도면 치수는 cm. LH 치수선은 벽 중심선을 포함한다.
// 벽 두께, 붙박이 가구, 문 위치와 여유 공간은 평면도를 보고 단순화한 추정값이다.
export const COMPLEX = '과천지식정보타운 S12블록';
export const NOTICE =
  'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=10&ccrCnntSysDsCd=03&mi=1026&panId=2015122300020960&uppAisTpCd=06';
export const S12_NOTICE_ID = new URL(NOTICE).searchParams.get('panId');
export const NOTICE_LIST =
  'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancList.do?mi=1026&srchUppAisTpCd=06&srchAisTpCd=10&srchY=Y';
export function studioLink(type) {
  return '?' + new URLSearchParams({ notice: S12_NOTICE_ID, type });
}
export const CHECKED = '2026.11.30';

export const HOUSING_PLANS = [
  {
    type: '16A',
    area: 16.98,
    width: 362,
    depth: 718,
    bathStart: 190.5,
    bathEnd: 265.5,
    entryX: 80,
    entryWidth: 102,
    kitchenTop: 160,
    kitchenEnd: 401,
    balconyX: 74,
    builtInDepth: 68,
    drawing: 'https://apply.lh.or.kr/lhapply/lhFile.do?fileid=69101639',
  },
  {
    type: '26A',
    area: 26.89,
    width: 402,
    depth: 928,
    bathStart: 230.5,
    bathEnd: 315.5,
    entryX: 108,
    entryWidth: 115,
    kitchenTop: 156,
    kitchenEnd: 383,
    balconyX: 76,
    builtInDepth: 0,
    drawing: 'https://apply.lh.or.kr/lhapply/lhFile.do?fileid=69101641',
  },
];

export const FURNITURE = ['bed', 'desk', 'wardrobe', 'chair', 'shelf', 'dresser'];
export const STORAGE_PREFIX = 'room-ggu-housing-s12-v1-';

export function planGeometry(plan) {
  const { width, depth, bathEnd, bathStart, kitchenEnd, kitchenTop, builtInDepth, balconyX } = plan;
  const balconyY = depth - 142;
  const living = { x: 12, y: bathEnd + 12, w: width - 24, d: balconyY - bathEnd - 24 };
  const kitchen = { x: 12, y: kitchenTop + 12, w: 62, d: kitchenEnd - kitchenTop - 12 };
  const builtIn = builtInDepth
    ? { x: bathStart, y: living.y, w: width - 12 - bathStart, d: builtInDepth }
    : null;
  const passage = { x: balconyX, y: balconyY - 64, w: 145, d: 52 };
  return { balconyY, living, kitchen, builtIn, passage };
}
