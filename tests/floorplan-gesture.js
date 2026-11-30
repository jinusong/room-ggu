export async function dragFloorplan(page, browserName, from, to) {
  if (browserName !== 'webkit') {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    return;
  }

  // macOS WebKit headless의 합성 마우스가 요청한 x좌표와 다른 값을 보낼 수 있다.
  // 큰 평면도의 상태·실행 취소 검사는 DOM 좌표를 고정한다. 실제 마우스 경로는 별도 검사에서 다룬다.
  await page.locator('#viewport-house canvas').evaluate(
    (canvas, { from, to }) => {
      const pointerId = 1000;
      const hit = document.elementFromPoint(from.x, from.y);
      if (hit !== canvas) throw Error(`포인터 시작점의 대상: ${hit?.tagName || '화면 밖'}`);
      const captureDescriptor = Object.getOwnPropertyDescriptor(canvas, 'setPointerCapture');
      const capture = canvas.setPointerCapture;
      canvas.setPointerCapture = (id) => {
        if (id !== pointerId) capture.call(canvas, id);
      };
      const dispatch = (type, { x, y }, buttons) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            clientX: x,
            clientY: y,
            pointerId,
            pointerType: 'mouse',
            isPrimary: true,
            button: type === 'pointermove' ? -1 : 0,
            buttons,
          }),
        );
      try {
        dispatch('pointerdown', from, 1);
        for (let step = 1; step <= 8; step++) {
          dispatch(
            'pointermove',
            { x: from.x + ((to.x - from.x) * step) / 8, y: from.y + ((to.y - from.y) * step) / 8 },
            1,
          );
        }
        dispatch('pointerup', to, 0);
      } finally {
        if (captureDescriptor)
          Object.defineProperty(canvas, 'setPointerCapture', captureDescriptor);
        else delete canvas.setPointerCapture;
      }
    },
    { from, to },
  );
}
