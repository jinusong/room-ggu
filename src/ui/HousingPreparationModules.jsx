import { useState } from 'preact/hooks';
import { HOUSING_FEATURES as features } from '../app/housing-features.js';
import { readProgress, updateProgress, clearProgress } from '../app/housing-progress.js';
import { readFurnitureNotes } from '../app/housing-furniture-notes.js';
import { housingPreparationItems } from '../app/housing-preparation.js';
import { HousingPreparation } from './HousingPreparation.jsx';
import { HousingFurnitureNotes } from './HousingFurnitureNotes.jsx';
import { HousingPreparationMemo } from './HousingPreparationMemo.jsx';
import { HousingNextSteps } from './HousingNextSteps.jsx';
import './HousingPreparationModules.css';

// 결과 화면과 확장 기능 사이의 단일 연결점. 기능을 꺼도 판정 함수에는 영향이 없다.
export function HousingPreparationModules({ answers, result, headingIds = {} }) {
  const [progress, setProgress] = useState(() =>
    features.preparationChecklist && features.checklistPersistence
      ? readProgress()
      : { checked: {}, saved: false },
  );
  const [furniture, setFurniture] = useState(() =>
    features.furnitureBridge ? readFurnitureNotes() : { notes: [], saved: false },
  );
  const [furnitureReady, setFurnitureReady] = useState(
    () => furniture.saved && furniture.notes.length > 0,
  );
  function check(id, value) {
    if (!features.checklistPersistence) {
      setProgress({ checked: { ...progress.checked, [id]: value }, saved: false });
      return;
    }
    const changes = { ...progress.pending, [id]: value };
    const next = updateProgress(changes, progress.checked);
    setProgress(next.saved ? next : { ...next, pending: changes });
  }
  function clear() {
    const saved = features.checklistPersistence && clearProgress();
    setProgress({ checked: {}, saved, clearFailed: features.checklistPersistence && !saved });
  }
  return (
    <>
      {features.preparationChecklist && (
        <HousingPreparation
          headingId={headingIds.checklist}
          answers={answers}
          checked={progress.checked}
          onCheck={check}
          onClear={clear}
          clearLabel={features.checklistPersistence ? '체크 기록 지우기' : '화면의 체크 지우기'}
          memoryNote={
            progress.clearFailed
              ? '화면의 체크는 지웠지만 저장 기록을 지우지 못했어요. 브라우저 설정에서 사이트 데이터를 확인하세요.'
              : !features.checklistPersistence
                ? '체크 표시는 이 결과 화면에서만 유지돼요.'
                : progress.saved
                  ? '체크 기록만 이 브라우저에 저장해요. 다시 진단해도 이어서 확인하며, 공고가 바뀌면 다시 살펴보세요. 진단 답변은 저장하지 않아요.'
                  : '이 브라우저에 체크 기록을 저장하지 못했어요. 이번 결과 화면에서만 유지돼요.'
          }
        />
      )}
      {features.furnitureBridge && (
        <HousingFurnitureNotes
          headingId={headingIds.furniture}
          notes={furniture.notes}
          saved={furniture.saved}
          onChange={(notes, saved) => setFurniture({ notes, saved })}
          onBridgeReadyChange={setFurnitureReady}
        />
      )}
      {features.preparationMemo && (
        <HousingPreparationMemo
          headingId={headingIds.memo}
          referenceDate={answers.referenceDate}
          result={result}
          items={features.preparationChecklist ? housingPreparationItems(answers) : []}
          checked={features.preparationChecklist ? progress.checked : {}}
          furniture={features.furnitureBridge ? furniture.notes : []}
        />
      )}
      <HousingNextSteps showPlanLinks={!furnitureReady} />
    </>
  );
}
