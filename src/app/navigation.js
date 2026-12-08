export const ROOM_EDITOR = './';
export const PATCH_NOTES = './patch-notes/2026-12-07/index.html';

// 디자인 가이드만 따로 열고, 나머지 주소는 모두 편집기를 연다.
// 2026-12-07에 없앤 공고·자가진단·가구 비교 주소(?view=housing, ?notice=, ?tool=…)도 편집기로 온다.
export function appView(params) {
  return params.get('view') === 'design-system' ? 'design-system' : 'room';
}
