// 여기서 기능별 기본값을 바꾼다. 끄더라도 자가진단과 기존 가구 배치는 유지된다.
const DEFAULTS = {
  preparationChecklist: true,
  checklistPersistence: true,
  preparationMemo: true,
  furnitureBridge: true,
};
const ENV_KEYS = {
  preparationChecklist: 'VITE_HOUSING_CHECKLIST',
  checklistPersistence: 'VITE_HOUSING_CHECKLIST_PERSISTENCE',
  preparationMemo: 'VITE_HOUSING_PREPARATION_MEMO',
  furnitureBridge: 'VITE_HOUSING_FURNITURE_BRIDGE',
};
export function resolveHousingFeatures(env = {}) {
  return Object.fromEntries(
    Object.entries(DEFAULTS).map(([key, fallback]) => [
      key,
      env[ENV_KEYS[key]] === 'false' ? false : env[ENV_KEYS[key]] === 'true' ? true : fallback,
    ]),
  );
}
export const HOUSING_FEATURES = resolveHousingFeatures(import.meta.env);
