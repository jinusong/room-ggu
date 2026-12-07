export const ROOM_EDITOR = '?editor=free';
export const HOUSING_HOME = '?view=housing';
export const HOUSING_DRAWINGS = HOUSING_HOME + '&scope=plans';
export const FURNITURE_FIT = '?tool=furniture-fit';
export const PATCH_NOTES = './patch-notes/2026-12-07/index.html';

export function appView(params, { furnitureBridge = true } = {}) {
  if (params.get('view') === 'design-system') return 'design-system';
  // 기존 편집기·모델 설정 링크의 동작을 보존한다.
  if (params.get('editor') === 'free' || params.has('model')) return 'room';
  if (params.get('tool') === 'furniture-fit' && furnitureBridge) return 'furniture-fit';
  if (params.get('tool') === 'housing') return 'housing-check';
  return 'housing';
}
