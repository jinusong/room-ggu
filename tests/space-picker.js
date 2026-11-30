// 방 선택 칸은 브라우저 기본 목록이 아니라 팝업 메뉴다. 열고 항목을 눌러 고른다.
export async function pickSpace(picker, value) {
  await picker.click();
  const options = picker.page().locator('[data-room-option]');
  if (typeof value === 'object') await options.nth(value.index).click();
  else await picker.page().locator(`[data-room-option="${value}"]`).click();
}
