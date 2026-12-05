import planData from './housing-plan-data.json' with { type: 'json' };
import { housingPlanCatalog } from './housing-plan-schema.js';
export { housingStorageKey, planSourceLabel } from './housing-plan-schema.js';
// 좌표와 도면 치수는 cm. LH 치수선은 벽 중심선을 포함한다.
// 벽 두께, 붙박이 가구, 문 위치와 여유 공간은 평면도를 보고 단순화한 추정값이다.
export const COMPLEX = '과천지식정보타운 S12블록';
export const NOTICE =
  'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=10&ccrCnntSysDsCd=03&mi=1026&panId=2015122300020960&uppAisTpCd=06';
export const S12_NOTICE_ID = new URL(NOTICE).searchParams.get('panId');
export const NOTICE_LIST =
  'https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancList.do?mi=1026&srchUppAisTpCd=06&srchAisTpCd=10&srchY=Y';
export function studioLink(value) {
  const plan =
    typeof value === 'string'
      ? HOUSING_PLANS.find(
          (p) => p.noticeId === S12_NOTICE_ID && p.type === value && p.variant === 'default',
        )
      : value;
  if (!plan || plan.sourceKind !== 'official-drawing')
    throw Error('공식 공고와 연결된 도면이 아니에요.');
  const params = new URLSearchParams({ notice: plan.noticeId, type: plan.type });
  if (plan.variant !== 'default') params.set('variant', plan.variant);
  return '?' + params;
}
export const CHECKED = '2026.11.30';

export const HOUSING_PLANS = housingPlanCatalog(planData);

export const S12_DEFAULT_PLANS = HOUSING_PLANS.filter(
  (plan) =>
    plan.noticeId === S12_NOTICE_ID &&
    plan.sourceKind === 'official-drawing' &&
    plan.variant === 'default',
);
export const FURNITURE = ['bed', 'desk', 'wardrobe', 'chair', 'shelf', 'dresser'];
export const STORAGE_PREFIX = 'room-ggu-housing-s12-v1-';

export function planGeometry(plan) {
  const { placement, fixed, clearances } = plan.structure;
  return {
    living: placement,
    obstacles: [...fixed.filter((v) => v.collision), ...clearances],
  };
}
