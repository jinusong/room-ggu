// 가구 종류·가로·깊이만 저장한다. 자가진단 답변이나 배치 좌표는 받지 않는다.
export const HOUSING_FURNITURE_KEY = 'room-ggu-housing-furniture-notes-v1';
export const NOTE_FURNITURE = [
  { type: 'bed', name: '침대' },
  { type: 'desk', name: '책상' },
];
export function furnitureMeasure(value) {
  if (!/^(?:\d+)(?:\.\d)?$/.test(String(value).trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 1500 ? n : null;
}
export function cleanFurnitureNotes(value) {
  if (!Array.isArray(value)) return [];
  return NOTE_FURNITURE.flatMap(({ type }) => {
    const item = value.find((n) => n?.type === type);
    const width = furnitureMeasure(item?.width),
      depth = furnitureMeasure(item?.depth);
    return width !== null && depth !== null ? [{ type, width, depth }] : [];
  });
}
export function readFurnitureNotes(storage = () => localStorage) {
  try {
    const raw = storage().getItem(HOUSING_FURNITURE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return { notes: data.version === 1 ? cleanFurnitureNotes(data.notes) : [], saved: true };
  } catch {
    return { notes: [], saved: false };
  }
}
export function writeFurnitureNotes(notes, storage = () => localStorage) {
  try {
    storage().setItem(
      HOUSING_FURNITURE_KEY,
      JSON.stringify({ version: 1, notes: cleanFurnitureNotes(notes) }),
    );
    return true;
  } catch {
    return false;
  }
}
export function clearFurnitureNotes(storage = () => localStorage) {
  try {
    storage().removeItem(HOUSING_FURNITURE_KEY);
    return true;
  } catch {
    return false;
  }
}
