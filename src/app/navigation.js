// 사이트의 기본 작업은 방 꾸미기다. 주거 안내는 명시적인 주소로 연다.
export const ROOM_HOME = './';
export const HOUSING_HOME = '?view=housing';
export const HOUSING_DRAWINGS = HOUSING_HOME + '&scope=plans';

export function appView(params, { furnitureBridge = true } = {}) {
  if (params.get('view') === 'design-system') return 'design-system';
  // 기존 편집기·모델 설정 링크의 동작을 보존한다.
  if (params.get('editor') === 'free' || params.has('model')) return 'room';
  if (params.get('tool') === 'furniture-fit' && furnitureBridge) return 'furniture-fit';
  if (params.get('tool') === 'housing') return 'housing-check';
  if (
    params.get('view') === 'housing' ||
    params.has('notice') ||
    params.has('type') ||
    params.get('tool') === 'furniture-fit'
  )
    return 'housing';
  return 'room';
}
