// false로 바꾸거나 배포 환경에 VITE_HOUSING_CHECKLIST=false를 지정하면 체크리스트만 뺀다.
export const HOUSING_FEATURES = {
  preparationChecklist: import.meta.env.VITE_HOUSING_CHECKLIST !== 'false',
};
