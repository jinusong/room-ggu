import { HOUSING_FEATURES } from '../app/housing-features.js';
import { S12_DEFAULT_PLANS } from '../app/housing-plans.js';
import { Action } from '../design/components.jsx';
import { Icon } from './icons.js';
export function FitLink({ plans }) {
  if (
    !HOUSING_FEATURES.furnitureBridge ||
    !S12_DEFAULT_PLANS.every((s) => plans.some((p) => p.id === s.id))
  )
    return null;
  return (
    <Action variant="secondary" href="?tool=furniture-fit">
      <Icon name="ruler" size={16} />내 가구로 두 주택형 비교
    </Action>
  );
}
