// 평면도 사진 읽기. 사진은 이 기기 밖으로 보내지 않는다.
// 방 경계는 plan-reader.js(이미지 처리), 방 이름과 치수 숫자는 Tesseract.js(글자 인식 모델, 한국어+영어)로 읽는다.
// 글자 인식 파일(엔진과 한국어·영어 데이터)은 처음 한 번 CDN에서 받아 브라우저에 보관한다.
import {
  MAX_SIDE,
  readPlanImage,
  labelRooms,
  readWidth,
  phrases,
  cleanForText,
  mergeLines,
  estimateWidth,
} from './plan-reader.js';

let workerPromise = null;
function ocrWorker(onProgress) {
  if (!workerPromise)
    workerPromise = import('tesseract.js')
      .then(({ createWorker }) =>
        createWorker(['kor', 'eng'], 1, {
          logger: (m) => {
            if (m.status && typeof m.progress === 'number') onProgress?.(m.status, m.progress);
          },
        }),
      )
      .catch((e) => {
        workerPromise = null;
        throw e;
      });
  return workerPromise;
}

// 파일을 긴 변 MAX_SIDE 이하의 캔버스로 줄인다.
export async function loadPlanImage(file) {
  if (!file || !/^image\//.test(file.type))
    throw Error('평면도 이미지 파일(PNG·JPG)을 골라 주세요.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return { canvas, url: canvas.toDataURL('image/png') };
}

// 1단계: 글자 없이 벽만으로 방을 찾는다. 바로 결과를 보여 주려고 따로 둔다.
export function readShape(canvas, lines = []) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return readPlanImage({ width: img.width, height: img.height, data: img.data }, { lines });
}

// 2단계: 글자를 읽어 방 이름과 가로 치수를 붙이고, 이름 위치로 방을 다시 나눈다.
// enlarge: 작은 도면은 치수 숫자가 몇 픽셀밖에 안 된다. 긴 변 1400px까지 키워 읽고 좌표는 되돌린다.
// 방 이름은 원래 크기에서 더 잘 읽혀서(공고 평면도 8장 실측) 키운 결과는 치수에만 쓴다.
// clean: 어두운 글자와 벽만 남긴 흑백 사진을 두 배로 키워 읽는다(나무·타일 무늬 바닥 위 방 이름).
export async function readText(canvas, onProgress, { enlarge = false, clean = false } = {}) {
  const worker = await ocrWorker(onProgress);
  const side = Math.max(canvas.width, canvas.height);
  const f = clean
    ? Math.min(2, Math.max(1, 1800 / side))
    : enlarge
      ? Math.min(2.5, Math.max(1, 1400 / side))
      : 1;
  let base = canvas;
  if (clean) {
    const img = canvas
      .getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height);
    const bw = cleanForText(img);
    base = document.createElement('canvas');
    base.width = bw.width;
    base.height = bw.height;
    base.getContext('2d').putImageData(new ImageData(bw.data, bw.width, bw.height), 0, 0);
  }
  let source = base;
  if (f > 1) {
    source = document.createElement('canvas');
    source.width = Math.round(canvas.width * f);
    source.height = Math.round(canvas.height * f);
    const ctx = source.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base, 0, 0, source.width, source.height);
  }
  const { data } = await worker.recognize(source, {}, { blocks: true });
  const back = (b) => ({ x0: b.x0 / f, y0: b.y0 / f, x1: b.x1 / f, y1: b.y1 / f });
  const lines = [];
  for (const block of data.blocks || [])
    for (const para of block.paragraphs || [])
      for (const line of para.lines || [])
        lines.push({
          words: (line.words || []).map((w) => ({ text: w.text, bbox: back(w.bbox) })),
        });
  return phrases(lines);
}

// 원래 사진과 흑백 사진을 차례로 읽어 합친다. 흑백으로 읽지 못하면 첫 결과만 쓴다.
export async function readAllText(canvas, onProgress) {
  const first = await readText(canvas, onProgress);
  const second = await readText(canvas, onProgress, { clean: true }).catch(() => []);
  return mergeLines(first, second);
}

// 원래 크기에서 전체 가로를 검산하지 못했으면 키운 사진으로 치수만 다시 읽는다.
export async function readMeasure(canvas, result, onProgress) {
  if (result.measured?.checked) return result.measured;
  if (Math.max(canvas.width, canvas.height) >= 1400) return result.measured;
  const lines = await readText(canvas, onProgress, { enlarge: true });
  const again = readWidth(lines, result.extent, result.wall);
  return again && (again.checked || !result.measured) ? again : result.measured;
}

export function readPlan(canvas, lines = []) {
  const shape = readShape(canvas, lines);
  if (shape.error) return shape;
  const labeled = labelRooms(shape.rooms, lines);
  return {
    ...shape,
    labeled,
    measured: lines.length ? readWidth(lines, shape.extent, shape.wall) : null,
    estimated: estimateWidth(shape, labeled),
  };
}
