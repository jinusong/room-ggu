// 이미 범위 안에 있는 소수 각도는 보정 과정에서 바꾸지 않는다.
export function normalizeAngle(degrees) {
  const angle = degrees % 360;
  if (angle < 0) return (angle + 360) % 360;
  return angle === 0 ? 0 : angle;
}
