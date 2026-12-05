// 답변·금액·지역을 받지 않는 체크 기록 전용 저장소. 내용이 바뀌면 버전/키를 올린다.
export const HOUSING_PROGRESS_KEY = 'room-ggu-housing-preparation-v1';
const IDS = new Set([
  'notice',
  'documents',
  'scope',
  'student-enrolled',
  'student-jobseeker',
  'student-status',
  'student-income',
  'youth-status',
  'youth-subscription',
  'category',
  'children',
  'car',
  'furniture',
  'drawing',
]);
export function cleanProgress(value) {
  return Object.fromEntries([...IDS].filter((id) => value?.[id] === true).map((id) => [id, true]));
}
export function readProgress(storage = () => localStorage) {
  try {
    const raw = storage().getItem(HOUSING_PROGRESS_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return { checked: data.version === 1 ? cleanProgress(data.checked) : {}, saved: true };
  } catch {
    return { checked: {}, saved: false };
  }
}
export function writeProgress(checked, storage = () => localStorage) {
  try {
    storage().setItem(
      HOUSING_PROGRESS_KEY,
      JSON.stringify({ version: 1, checked: cleanProgress(checked) }),
    );
    return true;
  } catch {
    return false;
  }
}
// 다른 탭에서 바꾼 항목은 두고, 사용자가 이 화면에서 바꾼 항목만 갱신한다.
export function updateProgress(changes, fallbackChecked = {}, storage = () => localStorage) {
  const latest = readProgress(storage);
  if (latest.saved) {
    const checked = cleanProgress({ ...latest.checked, ...changes });
    if (writeProgress(checked, storage)) return { checked, saved: true };
  }
  return { checked: cleanProgress({ ...fallbackChecked, ...changes }), saved: false };
}
export function clearProgress(storage = () => localStorage) {
  try {
    storage().removeItem(HOUSING_PROGRESS_KEY);
    return true;
  } catch {
    return false;
  }
}
