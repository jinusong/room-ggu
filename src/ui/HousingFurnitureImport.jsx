import { useState } from 'preact/hooks';
import { readFurnitureNotes, NOTE_FURNITURE } from '../app/housing-furniture-notes.js';
import './HousingPreparationModules.css';

export function HousingFurnitureImport({ onUse }) {
  const [notes] = useState(() => readFurnitureNotes().notes);
  if (!notes.length) return null;
  return (
    <section class="housing-furniture-import" aria-label="준비 메모에서 가구 치수 불러오기">
      <p>준비 메모에 저장한 가구</p>
      <div>
        {notes.map((note) => (
          <button type="button" key={note.type} onClick={() => onUse({ ...note })}>
            {NOTE_FURNITURE.find((n) => n.type === note.type).name} {note.width} × {note.depth} cm
            불러오기
          </button>
        ))}
      </div>
      <small>치수만 불러와요. 평면도에 놓기를 눌러야 배치에 추가돼요.</small>
    </section>
  );
}
