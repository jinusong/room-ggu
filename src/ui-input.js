export const DESKTOP_WIDTH = 900;

export const ITEM_DIRECTIONS = {
  ArrowLeft: { label: '왼쪽', arrow: '←', dx: -1, dz: 0 },
  ArrowUp: { label: '위', arrow: '↑', dx: 0, dz: -1 },
  ArrowDown: { label: '아래', arrow: '↓', dx: 0, dz: 1 },
  ArrowRight: { label: '오른쪽', arrow: '→', dx: 1, dz: 0 },
};

// 조합 확정 Enter와 실제 전송 Enter를 구별한다. Safari의 229 코드도 포함한다.
export const isComposingKey = (event) => event.isComposing || event.keyCode === 229;

export function parseStepperValue(text, min, max) {
  const raw = String(text).trim();
  if (!raw) return null;
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
