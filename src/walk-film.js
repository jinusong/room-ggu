// 그림을 그린 3D 캔버스만 복사한다. 녹화 중 창 크기가 바뀌어도 영상의 해상도는 고정한다.
export const PAN_SECONDS = 12;
export function filmSize(width, height) {
  const scale = Math.min(1, 1600 / width, 1080 / height);
  return {
    width: 2 * Math.floor((width * scale) / 2),
    height: 2 * Math.floor((height * scale) / 2),
  };
}
export function filmFormat(recorder = globalThis.MediaRecorder) {
  return ['video/mp4;codecs=avc1.42E028', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find(
    (format) => recorder?.isTypeSupported?.(format),
  );
}
export function filmClock(s) {
  const two = (n) => String(n).padStart(2, '0');
  return two(Math.floor(s / 60)) + ':' + two(s % 60);
}

export function recordWalk(source, auto, done) {
  const mimeType = filmFormat();
  const out = document.createElement('canvas');
  const { width, height } = filmSize(source.width, source.height);
  if (!mimeType || !out.captureStream)
    throw Error('이 브라우저에서는 영상을 녹화할 수 없어요. 최신 Chrome에서 열어 보세요.');
  if (!width || !height) throw Error('3D 화면이 뜨면 다시 눌러 주세요.');
  out.width = width;
  out.height = height;
  const g = out.getContext('2d', { alpha: false });
  const stream = out.captureStream(30);
  const chunks = [];
  let recorder, timer, error;
  const release = () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    for (const track of stream.getTracks()) track.stop();
  };
  const stop = () => {
    if (recorder.state === 'recording') recorder.stop();
    release();
  };
  function onVisibility() {
    if (document.hidden) stop();
  }
  const draw = () => {
    if (!source.width || !source.height) return;
    const scale = Math.min(width / source.width, height / source.height);
    const w = source.width * scale,
      h = source.height * scale;
    g.fillStyle = '#211e1a';
    g.fillRect(0, 0, width, height);
    g.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
  };
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data);
    };
    recorder.onerror = () => {
      error = true;
      stop();
    };
    recorder.onstop = () => {
      release();
      const type = (chunks[0]?.type || mimeType).split(';')[0];
      const blob = new Blob(chunks, { type });
      done(!error && blob.size ? { blob, auto, ext: type === 'video/mp4' ? 'mp4' : 'webm' } : null);
    };
    recorder.start();
    draw();
    // 멈춰서 바라본 시간도 영상에 남긴다.
    timer = setInterval(draw, 1000 / 30);
    document.addEventListener('visibilitychange', onVisibility);
    return { auto, started: performance.now(), stop };
  } catch {
    release();
    throw Error('녹화를 시작하지 못했어요. 브라우저의 영상 녹화 지원 여부를 확인해 주세요.');
  }
}
