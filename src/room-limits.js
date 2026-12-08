// 방 치수 범위(m). 실제 평면도에는 드레스룸·실외기실·팬트리처럼 1m보다 좁은 칸이 있어 가로·세로는 0.5m부터 받는다.
// 천장 높이는 그대로 1m부터다. 대화·입력란·파일 불러오기·평면도 사진이 모두 이 범위를 쓴다.
export const ROOM_SIDE = [0.5, 15];
export const ROOM_HEIGHT = [1, 15];
export const roomLimit = (key) => (key === 'h' ? ROOM_HEIGHT : ROOM_SIDE);
export const validRoomDim = (key, n) =>
  typeof n === 'number' && Number.isFinite(n) && n >= roomLimit(key)[0] && n <= roomLimit(key)[1];
export const ROOM_RANGE_MESSAGE = '방 치수는 가로·세로 0.5~15m, 천장 1~15m 범위로 알려주세요.';
