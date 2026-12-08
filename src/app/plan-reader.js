// 평면도 이미지에서 방 직사각형을 찾는다. 브라우저와 Node에서 같은 RGBA 배열로 실행한다.
// 1) 두꺼운 어두운 선을 벽으로 고르고(얇은 글자·치수선은 열림 연산으로 지움)
// 2) 바깥의 흰 배경을 벽 밖에서만 채워 집 안쪽을 구한 뒤
// 3) 바닥 색과 벽으로 나뉜 영역을 방으로 보고, 각 영역을 큰 직사각형 몇 개로 나눈다.
// 4) 맞닿은 방 사이의 벽에 빈틈이 있으면 문으로 본다.
// 결과 좌표는 이미지 픽셀이다. 실제 크기는 사용자가 확인한 가로 치수로 나중에 바꾼다.

import { ROOM_SIDE } from '../room-limits.js';

export const MAX_SIDE = 900;

function luma(data, i) {
  return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
}

// 정사각형 커널의 침식·팽창. 가로와 세로를 나눠 누적합으로 계산한다.
function morph(mask, W, H, r, erode) {
  if (r < 1) return mask.slice();
  const tmp = new Uint8Array(W * H),
    out = new Uint8Array(W * H),
    need = erode ? 2 * r + 1 : 1;
  const pass = (src, dst, len, count, at) => {
    const sum = new Int32Array(len + 1);
    for (let line = 0; line < count; line++) {
      for (let k = 0; k < len; k++) sum[k + 1] = sum[k] + src[at(line, k)];
      for (let k = 0; k < len; k++) {
        const a = Math.max(0, k - r),
          b = Math.min(len, k + r + 1),
          s = sum[b] - sum[a];
        // 침식은 커널이 모두 1이어야 1이다. 경계 밖은 0으로 본다.
        dst[at(line, k)] = erode ? (s >= need ? 1 : 0) : s >= need ? 1 : 0;
      }
    }
  };
  pass(mask, tmp, W, H, (y, x) => y * W + x);
  pass(tmp, out, H, W, (x, y) => y * W + x);
  return out;
}
const erode = (m, W, H, r) => morph(m, W, H, r, true);
const dilate = (m, W, H, r) => morph(m, W, H, r, false);
const open = (m, W, H, r) => dilate(erode(m, W, H, r), W, H, r);

// 4방향 연결 요소. labels는 0(배경)과 1..n이다.
function components(mask, W, H) {
  const labels = new Int32Array(W * H),
    sizes = [0],
    boxes = [null],
    stack = new Int32Array(W * H);
  let n = 0;
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || labels[s]) continue;
    n++;
    let top = 0,
      size = 0,
      x0 = W,
      y0 = H,
      x1 = -1,
      y1 = -1;
    stack[top++] = s;
    labels[s] = n;
    while (top) {
      const p = stack[--top],
        x = p % W,
        y = (p - x) / W;
      size++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const q of [
        x > 0 ? p - 1 : -1,
        x < W - 1 ? p + 1 : -1,
        y > 0 ? p - W : -1,
        y < H - 1 ? p + W : -1,
      ])
        if (q >= 0 && mask[q] && !labels[q]) {
          labels[q] = n;
          stack[top++] = q;
        }
    }
    sizes.push(size);
    boxes.push({ x0, y0, x1, y1 });
  }
  return { labels, sizes, boxes, count: n };
}

// 어두운 선의 가로·세로 연속 길이 가운데 3px 넘는 것의 중앙값을 벽 두께로 본다.
function wallThickness(dark, W, H) {
  const runs = [];
  const scan = (len, count, at) => {
    for (let line = 0; line < count; line += 2) {
      let run = 0;
      for (let k = 0; k <= len; k++) {
        if (k < len && dark[at(line, k)]) run++;
        else {
          if (run > 3 && run < len / 8) runs.push(run);
          run = 0;
        }
      }
    }
  };
  scan(W, H, (y, x) => y * W + x);
  scan(H, W, (x, y) => y * W + x);
  if (!runs.length) return 0;
  runs.sort((a, b) => a - b);
  // 글자 획보다 두꺼운 쪽(상위 절반)의 중앙값
  return runs[Math.floor(runs.length * 0.75)];
}

// 막대그래프 방식으로 마스크 안의 가장 큰 직사각형을 찾는다.
function largestRect(mask, W, x0, y0, x1, y1) {
  const w = x1 - x0 + 1,
    h = new Int32Array(w);
  let best = { area: 0 };
  for (let y = y0; y <= y1; y++) {
    for (let i = 0; i < w; i++) h[i] = mask[y * W + x0 + i] ? h[i] + 1 : 0;
    const stack = [];
    for (let i = 0; i <= w; i++) {
      const cur = i < w ? h[i] : 0;
      let start = i;
      while (stack.length && stack[stack.length - 1][1] >= cur) {
        const [s, height] = stack.pop(),
          area = height * (i - s);
        if (area > best.area) best = { area, x: x0 + s, y: y - height + 1, w: i - s, h: height };
        start = s;
      }
      stack.push([start, cur]);
    }
  }
  return best;
}

// 가장 흔한 값으로 바꾸는 창 필터. 나뭇결·글자·설비 선을 지운다.
function modeFilter(labels, W, H, r, k, keep) {
  const out = new Int8Array(W * H).fill(-1),
    counts = new Int32Array(k);
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!keep[p]) continue;
      counts.fill(0);
      for (let dy = -r; dy <= r; dy += 2)
        for (let dx = -r; dx <= r; dx += 2) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const q = yy * W + xx;
          if (keep[q] && labels[q] >= 0) counts[labels[q]]++;
        }
      let bi = labels[p],
        bc = -1;
      for (let j = 0; j < k; j++)
        if (counts[j] > bc) {
          bc = counts[j];
          bi = j;
        }
      out[p] = bi;
    }
  return out;
}

// 벽 띠의 틈 메우기. 가로 띠: 세로로 잰 벽 두께가 0.5t~1.8t인 벽 픽셀. 같은 행에서 띠와 띠 사이 틈이 maxGap 이하면 채운다.
function closeWallGaps(walls, W, H, t, maxGap) {
  const out = walls.slice(),
    doorGap = Math.round(t * 5),
    lo = Math.max(2, Math.floor(t * 0.5)),
    hi = Math.ceil(t * 1.8);
  for (const horizontal of [true, false]) {
    // 각 벽 픽셀의 수직 방향(가로 띠면 세로) 연속 길이
    const band = new Uint8Array(W * H);
    const lenA = horizontal ? H : W,
      count = horizontal ? W : H,
      at = horizontal ? (line, k) => k * W + line : (line, k) => line * W + k;
    for (let line = 0; line < count; line++) {
      let run = 0;
      for (let k = 0; k <= lenA; k++) {
        if (k < lenA && walls[at(line, k)]) run++;
        else {
          if (run >= lo && run <= hi) for (let j = k - run; j < k; j++) band[at(line, j)] = 1;
          run = 0;
        }
      }
    }
    // 띠를 따라가며 틈을 메운다.
    const lenB = horizontal ? W : H,
      rows = horizontal ? H : W,
      at2 = horizontal ? (row, k) => row * W + k : (row, k) => k * W + row;
    for (let row = 0; row < rows; row++) {
      let last = -1,
        lastBand = false;
      for (let k = 0; k < lenB; k++) {
        const isBand = band[at2(row, k)],
          isWall = walls[at2(row, k)];
        if (!isBand && !isWall) continue;
        // 띠와 띠 사이는 창 폭까지, 띠와 다른 벽 사이는 문 폭까지만 메운다.
        if (last >= 0 && k - last > 1) {
          const gap = k - last - 1,
            limit = isBand && lastBand ? maxGap : isBand || lastBand ? doorGap : 0;
          if (gap <= limit) for (let j = last + 1; j < k; j++) out[at2(row, j)] = 1;
        }
        last = k;
        lastBand = isBand;
      }
    }
  }
  return out;
}

// 영역 id를 씨앗 수만큼 나눈다. 거리 변환(벽까지 거리)이 큰 곳부터 채우는 마커 watershed.
function splitRegion(regionOf, regions, id, seeds, W, H) {
  const n = W * H,
    dist = new Int32Array(n);
  const inRegion = (p) => regionOf[p] === id;
  // 두 번 훑는 체스판 거리 변환
  const BIG = 1 << 20;
  for (let p = 0; p < n; p++) dist[p] = inRegion(p) ? BIG : 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!dist[p]) continue;
      let d = dist[p];
      if (x > 0) d = Math.min(d, dist[p - 1] + 1);
      if (y > 0) d = Math.min(d, dist[p - W] + 1);
      if (x > 0 && y > 0) d = Math.min(d, dist[p - W - 1] + 1);
      if (x < W - 1 && y > 0) d = Math.min(d, dist[p - W + 1] + 1);
      dist[p] = d;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const p = y * W + x;
      if (!dist[p]) continue;
      let d = dist[p];
      if (x < W - 1) d = Math.min(d, dist[p + 1] + 1);
      if (y < H - 1) d = Math.min(d, dist[p + W] + 1);
      if (x < W - 1 && y < H - 1) d = Math.min(d, dist[p + W + 1] + 1);
      if (x > 0 && y < H - 1) d = Math.min(d, dist[p + W - 1] + 1);
      dist[p] = d;
    }
  let maxD = 0;
  for (let p = 0; p < n; p++) if (dist[p] > maxD && dist[p] < BIG) maxD = dist[p];
  const label = new Int32Array(n),
    buckets = Array.from({ length: maxD + 1 }, () => []);
  const names = [...new Set(seeds.map((s) => s.name))];
  const ids = names.map((_, i) =>
    i === 0 ? id : regions.push({ id: regions.length, struct: regions[id].struct }) - 1,
  );
  for (const sd of seeds) {
    label[sd.p] = ids[names.indexOf(sd.name)];
    buckets[Math.min(maxD, dist[sd.p])].push(sd.p);
  }
  // 높은 거리부터: 이미 이름이 붙은 픽셀의 이웃을 자기 거리 칸에 넣는다.
  for (let level = maxD; level >= 0; level--) {
    const bucket = buckets[level];
    for (let i = 0; i < bucket.length; i++) {
      const p = bucket[i],
        x = p % W;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
        if (q < 0 || q >= n || label[q] || !inRegion(q)) continue;
        label[q] = label[p];
        buckets[Math.min(level, dist[q])].push(q);
      }
    }
  }
  for (let p = 0; p < n; p++) if (inRegion(p) && label[p]) regionOf[p] = label[p];
}

function readOnce({ width: W, height: H, data }, { debug = false, lines = [], thin = true } = {}) {
  const n = W * H;
  const L = new Float32Array(n);
  for (let p = 0; p < n; p++) L[p] = luma(data, p * 4);
  const dark = new Uint8Array(n);
  for (let p = 0; p < n; p++) dark[p] = L[p] < 90 ? 1 : 0;
  const t = wallThickness(dark, W, H);
  if (t < 3)
    return { error: '두꺼운 벽 선을 찾지 못했어요. 벽이 검게 칠해진 평면도를 올려 주세요.' };
  // 벽: 열림 연산으로 글자·치수선을 지운다. thin이면 작은 커널(최대 3px)로 얇은 칸막이벽까지 남기고,
  // 아니면 벽 두께의 0.3배 커널로 두꺼운 벽만 남긴다.
  let walls = open(
    dark,
    W,
    H,
    thin ? Math.min(3, Math.max(1, Math.round(t * 0.2))) : Math.max(1, Math.floor(t * 0.3)),
  );
  {
    const c = components(walls, W, H),
      big = Math.max(...c.sizes);
    const keep = c.sizes.map((s) => s >= big * 0.02);
    for (let p = 0; p < n; p++) walls[p] = walls[p] && keep[c.labels[p]] ? 1 : 0;
  }
  let x0 = W,
    y0 = H,
    x1 = -1,
    y1 = -1;
  for (let p = 0; p < n; p++)
    if (walls[p]) {
      const x = p % W,
        y = (p - x) / W;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  if (x1 - x0 < t * 6 || y1 - y0 < t * 6) return { error: '집 바깥 벽을 찾지 못했어요.' };
  // 창과 문 자리의 벽 틈을 메운다. 가로 벽 띠(세로 두께가 벽 두께쯤)는 같은 줄의 틈을, 세로 벽 띠는 같은 열의 틈을
  // 최대 maxGap까지 잇는다. 방 나누기에만 쓰고 문 찾기는 원래 벽으로 한다.
  const closed = closeWallGaps(walls, W, H, t, Math.round(Math.min(x1 - x0, y1 - y0) * 0.7));
  // 바깥: 벽 상자 바깥이거나, 상자 가장자리에서 흰 픽셀로만 이어진 곳.
  const outside = new Uint8Array(n),
    queue = new Int32Array(n);
  let qh = 0,
    qt = 0;
  const white = (p) => {
    const i = p * 4,
      r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    return L[p] >= 238 && Math.max(r, g, b) - Math.min(r, g, b) < 18;
  };
  for (let p = 0; p < n; p++) {
    const x = p % W,
      y = (p - x) / W;
    if (x < x0 || x > x1 || y < y0 || y > y1) outside[p] = 1;
    else if ((x === x0 || x === x1 || y === y0 || y === y1) && !closed[p] && white(p)) {
      outside[p] = 1;
      queue[qt++] = p;
    }
  }
  while (qh < qt) {
    const p = queue[qh++],
      x = p % W;
    for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W])
      if (q >= 0 && q < n && !outside[q] && !closed[q] && white(q)) {
        outside[q] = 1;
        queue[qt++] = q;
      }
  }
  const inside = new Uint8Array(n);
  for (let p = 0; p < n; p++) inside[p] = !outside[p] && !closed[p] ? 1 : 0;
  // 바닥 재질: 0 흰색(설비·가구 그림, 주변에 흡수), 1 무채색 타일, 2 나무 같은 따뜻한 색, 3 어두운 그림.
  const raw = new Int8Array(n).fill(-1);
  for (let p = 0; p < n; p++)
    if (inside[p]) {
      const i = p * 4,
        r = data[i],
        g = data[i + 1],
        b = data[i + 2],
        chroma = Math.max(r, g, b) - Math.min(r, g, b);
      raw[p] = L[p] >= 240 ? 0 : L[p] < 110 ? 3 : chroma >= 16 && r >= b ? 2 : 1;
    }
  const smooth = modeFilter(raw, W, H, Math.max(3, Math.round(t * 1.2)), 4, inside);
  // 구조 영역: 메운 벽으로 나뉜 집 안쪽 덩어리
  const struct = components(inside, W, H);
  const total = struct.sizes.reduce((a, b) => a + b, 0);
  const regionOf = new Int32Array(n),
    regions = [null];
  for (let id = 1; id <= struct.count; id++) {
    if (struct.sizes[id] < total * 0.02) continue;
    // 바깥(흰 배경)과 길게 맞닿은 덩어리는 복도나 바깥 마당으로 본다.
    let edge = 0,
      open = 0;
    const bx = struct.boxes[id];
    for (let y = bx.y0; y <= bx.y1; y++)
      for (let x = bx.x0; x <= bx.x1; x++) {
        const p = y * W + x;
        if (struct.labels[p] !== id) continue;
        for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
          if (q < 0 || q >= n || struct.labels[q] === id) continue;
          edge++;
          if (outside[q]) open++;
        }
      }
    // 방 이름 글자가 들어 있으면 남긴다(발코니처럼 한쪽이 창으로 열린 공간).
    const labeled = lines.some((line) => {
      if (!nameFor(line.text)) return false;
      const cx = Math.round((line.bbox.x0 + line.bbox.x1) / 2),
        cy = Math.round((line.bbox.y0 + line.bbox.y1) / 2);
      return cx >= 0 && cy >= 0 && cx < W && cy < H && struct.labels[cy * W + cx] === id;
    });
    if (!labeled && open > edge * 0.3 && struct.sizes[id] < Math.max(...struct.sizes)) continue;
    // 재질별로 다시 나눈다. 따뜻한 색과 타일이 모두 크면 둘로, 아니면 한 덩어리.
    const counts = [0, 0, 0, 0];
    for (let y = bx.y0; y <= bx.y1; y++)
      for (let x = bx.x0; x <= bx.x1; x++) {
        const p = y * W + x;
        if (struct.labels[p] === id && smooth[p] >= 0) counts[smooth[p]]++;
      }
    // 재질은 무채색(흰 타일·타일)과 따뜻한 색(나무) 둘로 본다.
    const neutral = counts[0] + counts[1] + counts[3],
      size = struct.sizes[id],
      split =
        neutral > size * 0.08 &&
        counts[2] > size * 0.08 &&
        Math.min(neutral, counts[2]) > total * 0.02;
    // 가는 연결(현관 타일과 조리대 그림이 모서리로 닿은 곳)을 끊으려고 재질 마스크를 한 번 깎는다.
    const cut = new Uint8Array(n);
    if (split) {
      const mats = [1, 2].map((m) => {
        const mask = new Uint8Array(n);
        for (let y = bx.y0; y <= bx.y1; y++)
          for (let x = bx.x0; x <= bx.x1; x++) {
            const p = y * W + x,
              v = smooth[p];
            if (struct.labels[p] === id && (m === 1 ? v === 0 || v === 1 || v === 3 : v === 2))
              mask[p] = 1;
          }
        return erode(mask, W, H, Math.max(1, Math.round(t * 0.6)));
      });
      for (let p = 0; p < n; p++) cut[p] = mats[0][p] ? 1 : mats[1][p] ? 2 : 0;
    }
    const material = (p) => (split && cut[p] ? cut[p] : -1);
    if (!split) {
      regions.push({ id: regions.length, struct: id });
      for (let y = bx.y0; y <= bx.y1; y++)
        for (let x = bx.x0; x <= bx.x1; x++)
          if (struct.labels[y * W + x] === id) regionOf[y * W + x] = regions.length - 1;
      continue;
    }
    const seen = new Uint8Array(n);
    const start = regions.length;
    for (let y = bx.y0; y <= bx.y1; y++)
      for (let x = bx.x0; x <= bx.x1; x++) {
        const s0 = y * W + x;
        if (struct.labels[s0] !== id || seen[s0] || material(s0) < 0) continue;
        const m = material(s0),
          pixels = [s0];
        seen[s0] = 1;
        for (let i = 0; i < pixels.length; i++) {
          const p = pixels[i],
            px = p % W;
          for (const q of [px > 0 ? p - 1 : -1, px < W - 1 ? p + 1 : -1, p - W, p + W])
            if (q >= 0 && q < n && !seen[q] && struct.labels[q] === id && material(q) === m) {
              seen[q] = 1;
              pixels.push(q);
            }
        }
        if (pixels.length < Math.max(size * 0.1, total * 0.02)) continue;
        // 벽을 따라 길쭉한 재질 조각(조리대·붙박이장 그림)은 방으로 보지 않는다.
        let px0 = W,
          py0 = H,
          px1 = 0,
          py1 = 0;
        for (const p of pixels) {
          const px = p % W,
            py = (p - px) / W;
          px0 = Math.min(px0, px);
          px1 = Math.max(px1, px);
          py0 = Math.min(py0, py);
          py1 = Math.max(py1, py);
        }
        const long = Math.max(px1 - px0, py1 - py0) + 1,
          short = Math.min(px1 - px0, py1 - py0) + 1;
        if (long / short > 3) continue;
        regions.push({ id: regions.length, struct: id });
        for (const p of pixels) regionOf[p] = regions.length - 1;
      }
    // 남은 픽셀(흰 설비·작은 조각)은 같은 덩어리 안의 가까운 재질 영역에 붙인다.
    for (let round = 0; round < W + H; round++) {
      let changed = 0;
      const next = regionOf.slice();
      for (let y = bx.y0; y <= bx.y1; y++)
        for (let x = bx.x0; x <= bx.x1; x++) {
          const p = y * W + x;
          if (struct.labels[p] !== id || regionOf[p]) continue;
          for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W])
            if (q >= 0 && q < n && regionOf[q] >= start && struct.labels[q] === id) {
              next[p] = regionOf[q];
              changed++;
              break;
            }
        }
      regionOf.set(next);
      if (!changed) break;
    }
  }
  // 한 영역에 서로 다른 방 이름이 둘 이상 있으면 이름 위치를 씨앗으로 나눈다. 벽에서 먼 곳부터 채워
  // 문틈처럼 좁은 곳에서 두 방이 만나게 한다(거리 변환 위의 watershed).
  const seeds = [];
  for (const line of lines) {
    const hit = nameFor(line.text);
    if (!hit) continue;
    const cx = Math.round((line.bbox.x0 + line.bbox.x1) / 2),
      cy = Math.round((line.bbox.y0 + line.bbox.y1) / 2);
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
    const p = cy * W + cx;
    if (regionOf[p]) seeds.push({ p, name: hit.name, region: regionOf[p] });
  }
  for (let id = 1; id < regions.length; id++) {
    const mine = seeds.filter((sd) => sd.region === id);
    if (new Set(mine.map((sd) => sd.name)).size < 2) continue;
    splitRegion(regionOf, regions, id, mine, W, H);
  }
  // 영역마다 큰 직사각형으로 나눈다.
  const rooms = [];
  for (const r of regions) {
    if (!r) continue;
    const mask = new Uint8Array(n);
    let rx0 = W,
      ry0 = H,
      rx1 = -1,
      ry1 = -1,
      area = 0;
    for (let p = 0; p < n; p++)
      if (regionOf[p] === r.id) {
        mask[p] = 1;
        area++;
        const x = p % W,
          y = (p - x) / W;
        if (x < rx0) rx0 = x;
        if (x > rx1) rx1 = x;
        if (y < ry0) ry0 = y;
        if (y > ry1) ry1 = y;
      }
    if (!area) continue;
    let left = area;
    for (let i = 0; i < 3 && left > 0; i++) {
      const best = largestRect(mask, W, rx0, ry0, rx1, ry1);
      if (!best.area || best.area < Math.max(area * 0.08, total * 0.02)) break;
      if (Math.min(best.w, best.h) < t * 2.5) break;
      rooms.push({
        region: r.id,
        struct: r.struct,
        part: i,
        x: best.x,
        y: best.y,
        w: best.w,
        h: best.h,
      });
      for (let y = best.y; y < best.y + best.h; y++)
        for (let x = best.x; x < best.x + best.w; x++) mask[y * W + x] = 0;
      left -= best.area;
    }
  }
  // 넓히기 전 직사각형(base)은 방 이름 정하기와 두 읽기(얇은 벽 포함/제외) 견주기에 쓴다.
  const base = rooms.map((r) => ({ ...r }));
  snapRooms(base, t);
  const kinds = labelRooms(base, lines);
  growOpen(rooms, struct.labels, W, H, (i) => openPlan(kinds[i]));
  snapRooms(rooms, t);
  rooms.forEach((r, i) => {
    const b = base[i];
    if (r.x !== b.x || r.y !== b.y || r.w !== b.w || r.h !== b.h)
      r.seed = { x: b.x, y: b.y, w: b.w, h: b.h };
  });
  const links = findLinks(rooms, walls, W, H, t);
  const exits = findExits(rooms, walls, W, H, t);
  // 집의 범위는 방에 닿은 벽 덩어리로 정한다. 도면 테두리·표제란 선처럼 방과 떨어진 긴 선은 뺀다.
  const extent = houseExtent(walls, rooms, W, H, t) || { x0, y0, x1, y1 };
  // 영역별 실제 픽셀 넓이(설비 그림까지 포함). 직사각형 조각보다 방 넓이에 가깝다.
  const areas = {};
  for (let p = 0; p < n; p++) if (regionOf[p]) areas[regionOf[p]] = (areas[regionOf[p]] || 0) + 1;
  return {
    width: W,
    height: H,
    wall: t,
    extent,
    areas,
    rooms,
    links,
    exits,
    base,
    ...(debug ? { debug: { walls: closed, inside, regionOf, smooth } } : {}),
  };
}

function houseExtent(walls, rooms, W, H, t) {
  if (!rooms.length) return null;
  const c = components(walls, W, H),
    touch = new Set(),
    reach = Math.ceil(t) + 2;
  const look = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const p = y * W + x;
    if (walls[p]) touch.add(c.labels[p]);
  };
  for (const r of rooms)
    for (let d = 1; d <= reach; d++) {
      for (let x = r.x; x < r.x + r.w; x += 2) {
        look(x, r.y - d);
        look(x, r.y + r.h - 1 + d);
      }
      for (let y = r.y; y < r.y + r.h; y += 2) {
        look(r.x - d, y);
        look(r.x + r.w - 1 + d, y);
      }
    }
  if (!touch.size) return null;
  const e = { x0: W, y0: H, x1: -1, y1: -1 };
  for (const id of touch) {
    const b = c.boxes[id];
    e.x0 = Math.min(e.x0, b.x0);
    e.y0 = Math.min(e.y0, b.y0);
    e.x1 = Math.max(e.x1, b.x1);
    e.y1 = Math.max(e.y1, b.y1);
  }
  return e;
}

// 칸막이벽을 남기는 방식과 두꺼운 벽만 남기는 방식을 모두 해 보고, 이름이 붙은 방이 많고 집 안을 많이 덮는 쪽을 고른다.
export function readPlanImage(img, options = {}) {
  const tries = [true, false].map((thin) => readOnce(img, { ...options, thin }));
  const score = (r) => {
    if (r.error) return -Infinity;
    const rooms = r.base || r.rooms,
      labeled = labelRooms(rooms, options.lines || []);
    const named = labeled.filter((x) => x.read).length,
      names = new Set(labeled.filter((x) => x.read).map((x) => x.name)).size;
    const box = (r.extent.x1 - r.extent.x0) * (r.extent.y1 - r.extent.y0),
      cover = rooms.reduce((a, x) => a + x.w * x.h, 0) / box;
    return names * 3 + named + cover * 6 - labeled.filter((x) => !x.read).length * 0.5;
  };
  return tries.reduce((best, r) => (score(r) > score(best) ? r : best));
}

// 거실·주방·현관(이름을 못 읽은 공간 포함)은 벽 없이 한 바닥으로 트여 있는 경우가 많다. 침실·욕실·발코니는
// 벽을 못 찾아 한 덩어리로 읽혀도 문으로 드나든다고 본다.
const OPEN_PLAN = new Set(['living', 'kitchen', 'entry']);
export const openPlan = (r) =>
  !!r && (OPEN_PLAN.has(r.type) || r.name === '거실·침실' || r.name === '공간');

// 벽 없이 이어진 한 바닥(거실·주방·현관처럼 같은 구조 덩어리)에 방이 둘 이상이면 직사각형 조각 사이에 남은
// 바닥(조리대 그림, 꺾인 통로)을 옆 방들이 나눠 갖도록 넓힌다. 한 번에 1px씩 돌아가며 넓혀 마주 보는 두 방이
// 가운데에서 만난다. 그래야 두 방이 맞닿아 트인 통로로 이어진다. 벽이나 다른 방에 닿으면 멈춘다.
export function growOpen(rooms, labels, W, H, grows = () => true) {
  const count = new Map();
  for (const r of rooms) count.set(r.struct, (count.get(r.struct) || 0) + 1);
  const owner = new Int32Array(W * H).fill(-1);
  rooms.forEach((r, i) => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) owner[y * W + x] = i;
  });
  const strip = (r, side) =>
    side === 'left'
      ? { x0: r.x - 1, x1: r.x - 1, y0: r.y, y1: r.y + r.h - 1 }
      : side === 'right'
        ? { x0: r.x + r.w, x1: r.x + r.w, y0: r.y, y1: r.y + r.h - 1 }
        : side === 'top'
          ? { x0: r.x, x1: r.x + r.w - 1, y0: r.y - 1, y1: r.y - 1 }
          : { x0: r.x, x1: r.x + r.w - 1, y0: r.y + r.h, y1: r.y + r.h };
  for (let round = 0; round < W + H; round++) {
    let grew = false;
    rooms.forEach((r, i) => {
      if (count.get(r.struct) < 2 || !grows(i)) return;
      for (const side of ['left', 'right', 'top', 'bottom']) {
        const s = strip(r, side);
        if (s.x0 < 0 || s.y0 < 0 || s.x1 >= W || s.y1 >= H) continue;
        let free = 0,
          total = 0;
        for (let y = s.y0; y <= s.y1; y++)
          for (let x = s.x0; x <= s.x1; x++) {
            const p = y * W + x;
            total++;
            if (labels[p] === r.struct && owner[p] < 0) free++;
          }
        if (free < total * 0.9) continue;
        for (let y = s.y0; y <= s.y1; y++)
          for (let x = s.x0; x <= s.x1; x++) if (owner[y * W + x] < 0) owner[y * W + x] = i;
        if (side === 'left') r.x--;
        if (side === 'top') r.y--;
        if (side === 'left' || side === 'right') r.w++;
        else r.h++;
        grew = true;
      }
    });
    if (!grew) break;
  }
}

// 다른 방과 맞닿지 않은 바깥 벽에서 벽이 끊긴 가장 긴 구간(현관문·창 자리)을 변마다 찾는다.
function findExits(rooms, walls, W, H, t) {
  const exits = [],
    band = Math.max(1, Math.round(t * 0.6));
  rooms.forEach((r, i) => {
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const vertical = side === 'left' || side === 'right',
        at =
          side === 'left' ? r.x : side === 'right' ? r.x + r.w : side === 'top' ? r.y : r.y + r.h,
        s = vertical ? r.y : r.x,
        e = vertical ? r.y + r.h : r.x + r.w;
      // 이 변에 다른 방이 맞닿은 구간은 바깥 벽이 아니다.
      const shared = rooms
        .filter((o, j) => j !== i)
        .filter((o) =>
          vertical
            ? Math.abs((side === 'left' ? o.x + o.w : o.x) - at) <= 1
            : Math.abs((side === 'top' ? o.y + o.h : o.y) - at) <= 1,
        )
        .map((o) => (vertical ? [o.y, o.y + o.h] : [o.x, o.x + o.w]));
      let best = { len: 0 },
        run = 0,
        start = s;
      for (let k = s; k <= e; k++) {
        let wall = 0,
          n = 0;
        const inner = k < e && !shared.some(([a, b]) => k >= a && k < b);
        if (inner)
          for (let d = -band; d <= band; d++) {
            const x = vertical ? at + d : k,
              y = vertical ? k : at + d;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            n++;
            wall += walls[y * W + x];
          }
        if (inner && n && wall / n < 0.35) {
          if (!run) start = k;
          run++;
        } else {
          if (run > best.len) best = { len: run, start };
          run = 0;
        }
      }
      if (best.len >= t * 2.5) exits.push({ room: i, side, ...best });
    }
  });
  return exits;
}

// 벽을 사이에 둔 두 방의 마주 보는 변을 벽 가운데로 모은다. 같은 벽에 닿은 변은 모두 한 줄로 맞춘다.
// 두 방씩 차례로 맞추면 먼저 맞춘 변이 뒤에서 어긋나므로, 마주 보는 변을 묶은 뒤 한꺼번에 옮긴다.
function snapRooms(rooms, t) {
  const gap = t * 2.2;
  for (const axis of ['x', 'y']) {
    const size = axis === 'x' ? 'w' : 'h',
      other = axis === 'x' ? 'y' : 'x',
      otherSize = axis === 'x' ? 'h' : 'w';
    // 변 번호: 방 i의 끝 = 2i, 시작 = 2i+1
    const parent = rooms.flatMap((_, i) => [2 * i, 2 * i + 1]);
    const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
    rooms.forEach((a, i) =>
      rooms.forEach((b, j) => {
        if (i === j) return;
        const overlap =
          Math.min(a[other] + a[otherSize], b[other] + b[otherSize]) - Math.max(a[other], b[other]);
        const d = b[axis] - (a[axis] + a[size]);
        if (overlap >= t && d >= -1 && d <= gap) parent[find(2 * i)] = find(2 * j + 1);
      }),
    );
    const groups = new Map();
    rooms.forEach((r, i) => {
      for (const [k, end] of [
        [2 * i, true],
        [2 * i + 1, false],
      ]) {
        const root = find(k);
        if (!groups.has(root)) groups.set(root, { ends: [], starts: [] });
        groups.get(root)[end ? 'ends' : 'starts'].push(i);
      }
    });
    const start = rooms.map((r) => r[axis]),
      end = rooms.map((r) => r[axis] + r[size]);
    for (const g of groups.values()) {
      if (!g.ends.length || !g.starts.length) continue;
      const mid = Math.round(
        (Math.max(...g.ends.map((i) => rooms[i][axis] + rooms[i][size])) +
          Math.min(...g.starts.map((i) => rooms[i][axis]))) /
          2,
      );
      for (const i of g.ends) end[i] = mid;
      for (const i of g.starts) start[i] = mid;
    }
    rooms.forEach((r, i) => {
      if (end[i] - start[i] < t) return;
      r[axis] = start[i];
      r[size] = end[i] - start[i];
    });
  }
}

// 맞닿은 두 방의 공유 변을 따라 원래 벽 마스크를 읽어 벽이 끊긴 가장 긴 구간을 문으로 본다.
function findLinks(rooms, walls, W, H, t) {
  const links = [];
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i],
        b = rooms[j];
      let edge = null;
      if (Math.abs(a.x + a.w - b.x) <= 1 || Math.abs(b.x + b.w - a.x) <= 1) {
        const x = Math.abs(a.x + a.w - b.x) <= 1 ? b.x : a.x;
        const s = Math.max(a.y, b.y),
          e = Math.min(a.y + a.h, b.y + b.h);
        if (e - s > t) edge = { vertical: true, at: x, s, e };
      } else if (Math.abs(a.y + a.h - b.y) <= 1 || Math.abs(b.y + b.h - a.y) <= 1) {
        const y = Math.abs(a.y + a.h - b.y) <= 1 ? b.y : a.y;
        const s = Math.max(a.x, b.x),
          e = Math.min(a.x + a.w, b.x + b.w);
        if (e - s > t) edge = { vertical: false, at: y, s, e };
      }
      if (!edge) continue;
      const same = a.struct === b.struct;
      // 벽 띠(두께만큼)에서 벽 픽셀 비율이 낮은 칸이 이어지는 가장 긴 구간
      let best = { len: 0 },
        run = 0,
        start = edge.s;
      const band = Math.max(1, Math.round(t * 0.6));
      for (let k = edge.s; k <= edge.e; k++) {
        let wall = 0,
          count = 0;
        if (k < edge.e)
          for (let d = -band; d <= band; d++) {
            const x = edge.vertical ? edge.at + d : k,
              y = edge.vertical ? k : edge.at + d;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            count++;
            wall += walls[y * W + x];
          }
        const open = k < edge.e && count && wall / count < 0.35;
        if (open) {
          if (!run) start = k;
          run++;
        } else {
          if (run > best.len) best = { len: run, start };
          run = 0;
        }
      }
      links.push({
        a: i,
        b: j,
        same,
        edge,
        // 같은 바닥이 이어진 두 조각은 벽이 없어도 통로로 잇는다.
        gap: same ? { start: edge.s, len: edge.e - edge.s } : best.len ? best : null,
      });
    }
  return links;
}

// 방 이름 글자로 공간 종류를 정한다.
const NAMES = [
  [/현관/, '현관', 'entry'],
  [/욕실|화장실/, '욕실', 'bathroom'],
  [/발코니|베란다/, '발코니', 'studio'],
  [/실외기/, '실외기실', 'studio'],
  [/드레스|파우더/, '드레스룸', 'studio'],
  [/주방|식당|부엌/, '주방', 'kitchen'],
  [/거실.*침실|침실.*거실/, '거실·침실', 'studio'],
  [/침실|방/, '침실', 'bedroom'],
  [/거실/, '거실', 'living'],
  // 글자 인식이 자주 틀리는 모양. 나무·타일 바닥 평면도를 흑백으로 읽을 때 실제로 나왔다
  // (심실→침실, 낭코나·발코너→발코니, 실믹기실→실외기실, 주발→주방, 헌관→현관).
  [/외기|실.기실/, '실외기실', 'studio'],
  [/코니|코나|코너|발코/, '발코니', 'studio'],
  [/주발/, '주방', 'kitchen'],
  [/헌관/, '현관', 'entry'],
  [/심실/, '침실', 'bedroom'],
  [/드레/, '드레스룸', 'studio'],
  [/욕/, '욕실', 'bathroom'],
  [/발/, '발코니', 'studio'],
];
function matchName(text) {
  const clean = String(text || '').replace(/\s+/g, '');
  for (const [re, name, type] of NAMES) {
    const m = re.exec(clean);
    if (m) return { name, type, clean, start: m.index, end: m.index + m[0].length };
  }
  return null;
}
export function nameFor(text) {
  const m = matchName(text);
  return m && { name: m.name, type: m.type };
}
// 한 낱말에 이름과 다른 글자가 붙어 읽히면("침실sssaid") 상자 가운데가 옆 방으로 밀린다.
// 글자 폭(한글 1, 그 밖 0.55)으로 이름 부분의 가로 범위만 남긴다.
function nameBox(bbox, m) {
  const width = (str) => [...str].reduce((n, c) => n + (/[가-힣]/.test(c) ? 1 : 0.55), 0);
  const total = width(m.clean);
  if (!total) return bbox;
  const k = (bbox.x1 - bbox.x0) / total;
  return {
    ...bbox,
    x0: bbox.x0 + width(m.clean.slice(0, m.start)) * k,
    x1: bbox.x0 + width(m.clean.slice(0, m.end)) * k,
  };
}

// 읽은 글자(줄 단위, 픽셀 상자)를 방에 붙인다. 이름이 없으면 위치와 크기로 짐작한다.
export function labelRooms(list, lines = []) {
  // 트인 바닥을 나눠 가지며 넓힌 직사각형은 이웃 방 이름 글자까지 덮을 수 있다. 이름은 넓히기 전 자리로 정한다.
  const rooms = list.map((r) => r.seed || r),
    named = rooms.map(() => []);
  for (const line of lines) {
    const m = matchName(line.text);
    if (!m) continue;
    const hit = { name: m.name, type: m.type },
      box = nameBox(line.bbox, m),
      cx = (box.x0 + box.x1) / 2,
      cy = (box.y0 + box.y1) / 2;
    let bi = -1,
      bd = Infinity;
    rooms.forEach((r, i) => {
      const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w)),
        dy = Math.max(r.y - cy, 0, cy - (r.y + r.h)),
        d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    if (bi < 0 || bd > (rooms[bi].w + rooms[bi].h) ** 2 / 16) continue;
    const r = rooms[bi];
    named[bi].push({ ...hit, d: (cx - r.x - r.w / 2) ** 2 + (cy - r.y - r.h / 2) ** 2 });
  }
  const area = (r) => r.w * r.h;
  const biggest = rooms.reduce((m, r, i) => (area(r) > area(rooms[m]) ? i : m), 0);
  return list.map((r, i) => {
    // 이름이 여럿 닿으면 방 가운데에 가장 가까운 것을 쓴다. 가장 큰 방은 거실·침실을 우선한다.
    const hits = named[i].sort((a, b) => a.d - b.d),
      hit = (i === biggest && hits.find((h) => ['거실·침실', '거실'].includes(h.name))) || hits[0];
    if (hit) return { ...r, name: hit.name, type: hit.type, read: true };
    if (i === biggest) return { ...r, name: '거실·침실', type: 'studio', read: false };
    return { ...r, name: '공간', type: 'studio', read: false };
  });
}

// 글자 인식 결과의 줄을 낱말 사이 간격으로 다시 나눈다. 한 줄에 떨어진 글자(방 이름과 치수)가 섞이지 않게 한다.
// lines: [{ words: [{ text, bbox }] }]
export function phrases(lines) {
  const out = [];
  for (const line of lines) {
    const words = (line.words || [])
      .filter((w) => w.text && w.text.trim())
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    let cur = null;
    for (const w of words) {
      const h = Math.max(4, w.bbox.y1 - w.bbox.y0);
      if (cur && w.bbox.x0 - cur.bbox.x1 < h * 1.5) {
        cur.text += w.text.trim();
        cur.bbox = {
          x0: Math.min(cur.bbox.x0, w.bbox.x0),
          y0: Math.min(cur.bbox.y0, w.bbox.y0),
          x1: Math.max(cur.bbox.x1, w.bbox.x1),
          y1: Math.max(cur.bbox.y1, w.bbox.y1),
        };
      } else {
        cur = { text: w.text.trim(), bbox: { ...w.bbox } };
        out.push(cur);
      }
    }
  }
  return out;
}

// 치수 숫자(mm)에서 집 전체 가로를 고른다. 도면 위·아래의 가로 숫자 가운데, 나머지 숫자의 합과 맞는 가장 큰 값.
export function readWidth(lines, extent, wall = 0) {
  const nums = [];
  for (const line of lines)
    for (const m of String(line.text).matchAll(/\d{3,5}/g)) {
      const v = Number(m[0]),
        cy = (line.bbox.y0 + line.bbox.y1) / 2;
      if (v >= 500 && v <= 20000 && (cy < extent.y0 || cy > extent.y1)) nums.push(v);
    }
  // 바깥 벽 두께가 12~45cm로 나오는 값만 집 전체 가로로 본다.
  const px = extent.x1 - extent.x0 + 1 - wall;
  const plausible = (mm) => !wall || ((wall * mm) / 10 / px >= 12 && (wall * mm) / 10 / px <= 45);
  const all = nums.slice();
  nums.splice(0, nums.length, ...all.filter(plausible));
  if (!nums.length) return null;
  nums.sort((a, b) => b - a);
  for (const total of nums) {
    const rest = all.filter((v) => v < total);
    // 세부 치수 두세 개의 합이 전체와 2% 안에서 맞으면 믿는다.
    for (let i = 0; i < rest.length; i++)
      for (let j = i + 1; j < rest.length; j++) {
        if (Math.abs(rest[i] + rest[j] - total) <= total * 0.02)
          return { mm: total, checked: true };
        for (let k = j + 1; k < rest.length; k++)
          if (Math.abs(rest[i] + rest[j] + rest[k] - total) <= total * 0.02)
            return { mm: total, checked: true };
      }
  }
  return { mm: nums[0], checked: false };
}

// 도면에 치수가 없을 때 방 넓이로 축척을 어림한다. 이름을 읽은 공간마다 흔한 넓이로 1px이 몇 cm인지 하나씩 내고
// 무게를 준 가운데 값을 쓴다. 넓이는 영역의 실제 픽셀(설비 그림 포함)로 잰다. 흔한 넓이는 치수를 아는 공고 평면도
// 10장에서 잰 값의 가운데 값이다. 욕실이 가장 고르고(2~3㎡) 거실·주방이 한 영역이면 둘을 합친 넓이로 본다.
// 따로 떨어진 침실이 있는 집의 거실·침실은 거실로 본다. 이름을 하나도 못 읽으면 가장 큰 공간을 14㎡로 본다(rough).
// 벽이 끊겨 방 둘이 한 영역으로 읽히면 넓이가 커져 축척이 작아진다. 그래서 발코니를 뺀 집 넓이가 최저주거기준
// (1인 가구 14㎡)보다 작게 나오면 14㎡에 맞추고 floor로 알린다.
const TYPICAL = {
  욕실: [2.5, 3],
  현관: [2.2, 1.5],
  발코니: [3.8, 1],
  침실: [8.5, 1],
  '거실·침실': [14, 1],
  거실: [30, 1],
  주방: [6, 0.3],
};
const LIVING = ['거실·침실', '거실'];
const OUTSIDE = ['발코니', '실외기실'];
const MIN_HOME = 14;
export function estimateWidth(result, labeled) {
  const regions = new Map();
  for (const r of labeled) {
    const key = r.region ?? `${r.x},${r.y}`,
      g = regions.get(key) || { rect: 0, names: new Set() };
    g.rect += r.w * r.h;
    if (r.read) g.names.add(r.name);
    regions.set(key, g);
  }
  const area = (key, g) => result.areas?.[key] || g.rect;
  const multi = [...regions.values()].some((g) => g.names.has('침실'));
  const votes = [];
  for (const [key, g] of regions) {
    let names = [...g.names]
      .map((n) => (multi && n === '거실·침실' ? '거실' : n))
      .filter((n, i, all) => TYPICAL[n] && all.indexOf(n) === i);
    if (names.some((n) => LIVING.includes(n))) names = names.filter((n) => n !== '주방');
    if (!names.length) continue;
    const typical = names.reduce((sum, n) => sum + TYPICAL[n][0], 0),
      weight = Math.min(...names.map((n) => TYPICAL[n][1])) / names.length;
    votes.push({ cm: Math.sqrt((typical * 1e4) / area(key, g)), weight, names });
  }
  let rough = false;
  if (!votes.length && regions.size) {
    const [key, g] = [...regions].reduce((m, x) => (area(...x) > area(...m) ? x : m));
    votes.push({
      cm: Math.sqrt((TYPICAL['거실·침실'][0] * 1e4) / area(key, g)),
      weight: 1,
      names: [],
    });
    rough = true;
  }
  if (!votes.length) return null;
  votes.sort((a, b) => a.cm - b.cm);
  const half = votes.reduce((n, v) => n + v.weight, 0) / 2;
  let acc = 0,
    cmPerPx = votes[0].cm;
  for (const v of votes) {
    acc += v.weight;
    cmPerPx = v.cm;
    if (acc >= half) break;
  }
  let floor = false,
    insidePx = 0;
  for (const [key, g] of regions)
    if (![...g.names].every((n) => OUTSIDE.includes(n)) || !g.names.size) insidePx += area(key, g);
  if (insidePx && (insidePx * cmPerPx * cmPerPx) / 1e4 < MIN_HOME) {
    cmPerPx = Math.sqrt((MIN_HOME * 1e4) / insidePx);
    floor = true;
  }
  const { extent, wall } = result;
  const cm = (extent.x1 - extent.x0 + 1 - wall) * cmPerPx;
  if (cm < 150 || cm > 1500) return null;
  return {
    cm: Math.round(cm / 10) * 10,
    basis: [...new Set(votes.flatMap((v) => v.names))],
    rough,
    floor,
  };
}

// 글자 인식용 흑백 사진. 나무 무늬·체크 타일 바닥 위의 방 이름은 그대로 읽으면 무늬에 묻힌다.
// 어두운 글자와 벽만 검게, 나머지는 희게 바꾼다.
export function cleanForText({ width, height, data }, threshold = 120) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let p = 0, i = 0; p < width * height; p++, i += 4) {
    const v = luma(data, i) < threshold ? 0 : 255;
    out[i] = out[i + 1] = out[i + 2] = v;
    out[i + 3] = 255;
  }
  return { width, height, data: out };
}

// 두 번 읽은 글자를 합친다. 같은 자리(겹침 절반 이상)에서 같은 글자를 읽었으면 하나만 남긴다.
export function mergeLines(a, b) {
  const overlap = (p, q) => {
    const w = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0),
      h = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
    if (w <= 0 || h <= 0) return 0;
    const area = (r) => (r.x1 - r.x0) * (r.y1 - r.y0);
    return (w * h) / Math.min(area(p), area(q));
  };
  const out = a.slice();
  for (const line of b)
    if (!out.some((x) => x.text === line.text && overlap(x.bbox, line.bbox) > 0.5)) out.push(line);
  return out;
}

// 픽셀 결과를 시작 구조(cm)로 바꾼다. widthCm은 바깥 벽 중심선 사이의 가로 길이다.
// labeled의 각 방에 keep:false를 주면 뺀다. 50cm보다 좁은 조각은 narrowParts대로 옆 공간에 합치거나 뺀다.
// 편집기의 방은 한 변이 50cm 이상이어야 한다(room-limits.js). 드레스룸·실외기실은 들어가고
// 조리대 앞 띠처럼 그보다 좁은 조각만 남는다.
export function fitsRoom(result, room, widthCm) {
  const cm = widthCm / (result.extent.x1 - result.extent.x0 + 1 - result.wall);
  return (
    Math.min(room.w, room.h) * cm >= ROOM_SIDE[0] * 100 &&
    Math.max(room.w, room.h) * cm <= ROOM_SIDE[1] * 100
  );
}

// 50cm보다 좁은 조각을 어떻게 할지 정한다. 벽 없이 이어진 옆 공간(같은 구조 덩어리)에 긴 변이 닿으면
// 그 공간을 조각 두께만큼 넓혀 합치고(into), 아니면 넣지 않는다(drop). 끈 공간에는 합치지 않는다.
export function narrowParts(result, labeled, widthCm) {
  const out = new Map(),
    usable = (r) => r && r.keep !== false && fitsRoom(result, r, widthCm);
  labeled.forEach((r, i) => {
    if (r.keep === false || fitsRoom(result, r, widthCm)) return;
    let best = null;
    for (const l of result.links || []) {
      const j = l.a === i ? l.b : l.b === i ? l.a : -1;
      if (j < 0 || !l.same || !usable(labeled[j])) continue;
      // 세로 경계면 조각은 옆에 붙어 있으니 가로가 좁아야 하고, 가로 경계면 세로가 좁아야 한다.
      if (l.edge.vertical ? r.w > r.h : r.h > r.w) continue;
      const len = l.edge.e - l.edge.s;
      if (!best || len > best.len) best = { into: j, len, vertical: l.edge.vertical };
    }
    out.set(i, best || { drop: true });
  });
  return out;
}

export function planSpec(result, labeled, widthCm) {
  const { extent, wall } = result;
  const pxWidth = extent.x1 - extent.x0 + 1 - wall; // 바깥 벽 중심선 사이
  const cm = widthCm / pxWidth;
  const narrow = narrowParts(result, labeled, widthCm);
  const keep = labeled
    .map((r, i) => ({ ...r, index: i }))
    .filter((r) => r.keep !== false && !narrow.has(r.index));
  // 좁은 조각을 합칠 공간을 조각 쪽으로 넓힌다. 공간의 다른 쪽 길이는 그대로 둔다.
  for (const [i, n] of narrow) {
    if (!n.into && n.into !== 0) continue;
    const part = labeled[i],
      room = keep.find((k) => k.index === n.into);
    if (n.vertical) {
      const x0 = Math.min(room.x, part.x),
        x1 = Math.max(room.x + room.w, part.x + part.w);
      room.x = x0;
      room.w = x1 - x0;
    } else {
      const y0 = Math.min(room.y, part.y),
        y1 = Math.max(room.y + room.h, part.y + part.h);
      room.y = y0;
      room.h = y1 - y0;
    }
  }
  const skipped = [...narrow].filter(([, n]) => n.drop).map(([i]) => labeled[i]);
  if (!keep.length) return { rooms: [], links: [], cmPerPx: cm, skipped };
  const minX = Math.min(...keep.map((r) => r.x)),
    minY = Math.min(...keep.map((r) => r.y));
  const used = new Map();
  const rooms = keep.map((r) => {
    const count = (used.get(r.name) || 0) + 1;
    used.set(r.name, count);
    return {
      id: `r${r.index}`,
      name: r.name,
      type: r.type,
      box: {
        x: Math.round((r.x - minX) * cm),
        y: Math.round((r.y - minY) * cm),
        w: Math.round(r.w * cm),
        d: Math.round(r.h * cm),
      },
      count,
    };
  });
  // 반올림으로 생긴 작은 겹침은 작은 방 쪽을 줄여 없앤다.
  for (const a of rooms)
    for (const b of rooms) {
      if (a === b || a.box.w * a.box.d < b.box.w * b.box.d) continue;
      const ox = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x),
        oy = Math.min(a.box.y + a.box.d, b.box.y + b.box.d) - Math.max(a.box.y, b.box.y);
      if (ox <= 0 || oy <= 0) continue;
      if (ox <= oy) {
        if (b.box.x < a.box.x) b.box.w -= ox;
        else {
          b.box.x += ox;
          b.box.w -= ox;
        }
      } else if (b.box.y < a.box.y) b.box.d -= oy;
      else {
        b.box.y += oy;
        b.box.d -= oy;
      }
    }
  const min = ROOM_SIDE[0] * 100,
    ids = new Set(rooms.filter((r) => r.box.w >= min && r.box.d >= min).map((r) => r.id));
  // 같은 이름이 여럿이면 번호를 붙인다.
  for (const r of rooms) if ((used.get(r.name) || 0) > 1) r.name = `${r.name} ${r.count}`;
  const links = linksFor(result, labeled, narrow, ids, cm, rooms);
  // 현관: 다른 방과 맞닿지 않은 벽에서 벽이 끊긴 가장 긴 구간을 현관문으로 본다.
  const SIDE = { top: 'back', bottom: 'front', left: 'left', right: 'right' };
  for (const r of rooms) {
    if (r.type !== 'entry' || !ids.has(r.id)) continue;
    const i = Number(r.id.slice(1)),
      px = keep.find((k) => k.index === i),
      exit = (result.exits || []).filter((x) => x.room === i).sort((a, b) => b.len - a.len)[0];
    if (!exit) continue;
    const vertical = exit.side === 'left' || exit.side === 'right',
      mid = vertical ? px.y + px.h / 2 : px.x + px.w / 2;
    r.entrance = {
      wall: SIDE[exit.side],
      offset: Math.round((((exit.start + exit.len / 2 - mid) * cm) / 100) * 100) / 100,
    };
  }
  const guessed = connectAll(
    rooms.filter((r) => ids.has(r.id)),
    links,
  );
  return {
    rooms: rooms.filter((r) => ids.has(r.id)).map(({ count, ...r }) => r),
    links: [...links, ...guessed],
    guessed: guessed.length,
    cmPerPx: cm,
    skipped,
  };
}

// 사진에서 찾은 연결을 시작 구조의 문으로 바꾼다.
// - 벽 없이 이어진 같은 바닥의 두 조각은 트인 통로(open)로 잇는다.
// - 벽이 끊긴 자리는 문이다. 평면도마다 문 기호를 실제보다 작게 그리기도 해서 벽 두께의 2.5배(약 20cm)부터
//   문으로 보고 60cm보다 좁게 그려졌으면 폭은 80cm로 가정하고 자리만 따른다.
// - 한 문이 트인 바닥 두 조각에 걸쳐 그려졌으면(조각 경계가 문 위를 지나면) 한 문으로 합쳐 맞닿은 벽이 긴 쪽에 둔다.
function linksFor(result, labeled, narrow, ids, cm, rooms) {
  const alias = (i) => (narrow.get(i) && !narrow.get(i).drop ? narrow.get(i).into : i),
    has = (i) => ids.has(`r${i}`),
    m = (px) => (px * cm) / 100,
    links = [],
    pairs = new Set();
  const add = (a, b, link) => {
    const key = [a, b].sort().join();
    if (a === b || pairs.has(key)) return;
    pairs.add(key);
    links.push({ rooms: [`r${a}`, `r${b}`], ...link });
  };
  // 시작 구조의 두 상자가 실제로 맞닿은 길이(m). 좁은 조각을 합쳐 상자가 넓어진 뒤의 값이다.
  const box = (i) => rooms.find((r) => r.id === `r${i}`)?.box,
    touch = (a, b) => {
      const A = box(a),
        B = box(b);
      if (!A || !B) return 0;
      if (Math.abs(A.x + A.w - B.x) <= 2 || Math.abs(B.x + B.w - A.x) <= 2)
        return (Math.min(A.y + A.d, B.y + B.d) - Math.max(A.y, B.y)) / 100;
      if (Math.abs(A.y + A.d - B.y) <= 2 || Math.abs(B.y + B.d - A.y) <= 2)
        return (Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x)) / 100;
      return 0;
    };
  for (const l of result.links) {
    const a = alias(l.a),
      b = alias(l.b);
    if (!l.same || !has(a) || !has(b)) continue;
    const len = touch(a, b);
    if (openPlan(labeled[a]) && openPlan(labeled[b])) {
      if (len >= 0.6) add(a, b, { open: true });
    } else if (len >= 0.7)
      // 벽을 못 찾은 침실·욕실·발코니 경계는 맞닿은 벽 가운데 문으로 잇는다.
      add(a, b, { width: Math.max(0.6, Math.min(1.2, Math.round((len - 0.15) * 100) / 100)) });
  }
  const doors = [];
  for (const l of result.links) {
    if (l.same || !l.gap || l.gap.len < 2) continue;
    const a = alias(l.a),
      b = alias(l.b);
    if (!has(a) || !has(b)) continue;
    doors.push({
      a,
      b,
      line: `${l.edge.vertical}:${l.edge.at}`,
      s: l.gap.start,
      e: l.gap.start + l.gap.len,
      edges: [{ a, b, s: l.edge.s, e: l.edge.e }],
    });
  }
  // 한 방(R)과 같은 바닥의 두 조각(O1, O2) 사이에 이어 붙은 틈은 하나로 합친다.
  const struct = (i) => labeled[i]?.struct;
  for (let i = 0; i < doors.length; i++)
    for (let j = doors.length - 1; j > i; j--) {
      const p = doors[i],
        q = doors[j];
      if (p.line !== q.line || Math.max(p.s, q.s) - Math.min(p.e, q.e) > 2) continue;
      const shared = [p.a, p.b].find((x) => x === q.a || x === q.b);
      if (shared === undefined) continue;
      const po = p.a === shared ? p.b : p.a,
        qo = q.a === shared ? q.b : q.a;
      if (po === qo || struct(po) !== struct(qo)) continue;
      p.s = Math.min(p.s, q.s);
      p.e = Math.max(p.e, q.e);
      p.edges.push(...q.edges);
      doors.splice(j, 1);
    }
  for (const d of doors) {
    if (d.e - d.s < result.wall * 2.5 || m(d.e - d.s) < 0.2) continue;
    // 문이 걸친 벽이 짧으면 같은 줄에서 같은 바닥의 다른 조각과 맞닿은 벽도 후보로 본다(벽 끝으로 당겨 둔다).
    for (const l of result.links) {
      const a = alias(l.a),
        b = alias(l.b);
      if (`${l.edge.vertical}:${l.edge.at}` !== d.line || !has(a) || !has(b)) continue;
      const [r0, o0] = [d.a, d.b].includes(a) ? [a, b] : [b, a];
      if (![d.a, d.b].includes(r0)) continue;
      const other = r0 === d.a ? d.b : d.a;
      if (
        o0 !== other &&
        struct(o0) === struct(other) &&
        !d.edges.some((e) => e.a === a && e.b === b)
      )
        d.edges.push({ a, b, s: l.edge.s, e: l.edge.e });
    }
    const center = (d.s + d.e) / 2,
      away = (e) => Math.max(0, e.s - center, center - e.e),
      fit = d.edges
        .filter((e) => touch(e.a, e.b) >= 0.7)
        .sort((x, y) => away(x) - away(y) || y.e - y.s - (x.e - x.s))[0];
    if (!fit) continue;
    const len = m(d.e - d.s);
    add(fit.a, fit.b, {
      width: len >= 0.6 ? Math.min(1.2, Math.round((len - 0.05) * 100) / 100) : 0.8,
      offset: Math.round(m(center - (fit.s + fit.e) / 2) * 100) / 100,
    });
  }
  return links;
}

// 현관(없으면 가장 큰 공간)에서 걸어 갈 수 없는 공간이 남으면 이미 이어진 공간과 맞닿은 벽 가운데에 문을
// 어림해 둔다. 거실·주방·현관 쪽 벽을 먼저 고르고 같으면 더 길게 맞닿은 벽을 고른다. 사진에서 찾은 문이 아니므로
// 몇 개를 어림했는지 돌려줘 화면에 알린다.
const HUB = new Set(['living', 'kitchen', 'entry']);
function connectAll(rooms, links) {
  if (rooms.length < 2) return [];
  const area = (r) => r.box.w * r.box.d,
    root =
      rooms.find((r) => r.type === 'entry') || rooms.reduce((a, b) => (area(b) > area(a) ? b : a));
  const edge = (A, B) => {
    if (Math.abs(A.x + A.w - B.x) <= 2 || Math.abs(B.x + B.w - A.x) <= 2)
      return Math.min(A.y + A.d, B.y + B.d) - Math.max(A.y, B.y);
    if (Math.abs(A.y + A.d - B.y) <= 2 || Math.abs(B.y + B.d - A.y) <= 2)
      return Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    return 0;
  };
  const guessed = [],
    all = () => [...links, ...guessed];
  for (;;) {
    const reached = new Set([root.id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const l of all()) {
        const [a, b] = l.rooms;
        if (reached.has(a) !== reached.has(b)) {
          reached.add(a);
          reached.add(b);
          grew = true;
        }
      }
    }
    let best = null;
    for (const u of rooms) {
      if (reached.has(u.id)) continue;
      for (const v of rooms) {
        if (!reached.has(v.id)) continue;
        const len = edge(u.box, v.box);
        if (len < 70) continue;
        const score = (HUB.has(v.type) ? 10000 : 0) + len;
        if (!best || score > best.score) best = { u, v, score };
      }
    }
    if (!best) return guessed;
    guessed.push({ rooms: [best.v.id, best.u.id], width: 0.8, guessed: true });
  }
}
