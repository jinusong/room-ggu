const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const point = (v) => Array.isArray(v) && v.length === 2 && v.every(finite);
const box = (v) => v && ['x', 'y', 'w', 'd'].every((k) => finite(v[k])) && v.w > 0 && v.d > 0;
const assert = (ok, message) => {
  if (!ok) throw Error('도면 데이터: ' + message);
};
const inside = (p, polygon) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x, y] = polygon[i],
      [xx, yy] = polygon[j];
    if (y > p[1] !== yy > p[1] && p[0] < ((xx - x) * (p[1] - y)) / (yy - y) + x) hit = !hit;
  }
  return hit;
};
function placementInside(rect, outline) {
  const xs = [
    rect.x,
    ...outline.map((p) => p[0]).filter((x) => x > rect.x && x < rect.x + rect.w),
    rect.x + rect.w,
  ].sort((a, b) => a - b);
  const ys = [
    rect.y,
    ...outline.map((p) => p[1]).filter((y) => y > rect.y && y < rect.y + rect.d),
    rect.y + rect.d,
  ].sort((a, b) => a - b);
  return xs
    .slice(1)
    .every((x, i) =>
      ys
        .slice(1)
        .every(
          (y, j) =>
            x === xs[i] || y === ys[j] || inside([(x + xs[i]) / 2, (y + ys[j]) / 2], outline),
        ),
    );
}

// 등록된 정적 데이터만 사용한다. 원본 도면과 대조한 뒤 catalog에 추가한다.
export function validateHousingPlan(plan) {
  assert(
    plan &&
      typeof plan.id === 'string' &&
      plan.id &&
      typeof plan.complexId === 'string' &&
      plan.complexId,
    '단지와 도면 ID가 필요해요.',
  );
  assert(
    typeof plan.type === 'string' && plan.type && typeof plan.variant === 'string' && plan.variant,
    '주택형·변형 ID가 필요해요.',
  );
  assert(
    ['official-drawing', 'template'].includes(plan.sourceKind),
    '공식 도면과 체험 템플릿을 구분해 주세요.',
  );
  assert(
    [plan.area, plan.width, plan.depth].every((v) => finite(v) && v > 0),
    '면적·외곽 치수가 올바르지 않아요.',
  );
  assert(
    ['complexName', 'region', 'checkedAt', 'family'].every(
      (k) => typeof plan[k] === 'string' && plan[k],
    ),
    '단지·지역·확인일·구조 분류가 필요해요.',
  );
  if (plan.sourceKind === 'official-drawing') {
    assert(typeof plan.noticeId === 'string' && plan.noticeId, '공식 공고 번호가 필요해요.');
    let url, noticeUrl;
    try {
      url = new URL(plan.drawing);
      noticeUrl = new URL(plan.noticeUrl);
    } catch {}
    assert(
      url?.protocol === 'https:' && ['apply.lh.or.kr', 'www.i-sh.co.kr'].includes(url.hostname),
      '공식 도면 원문 주소가 필요해요.',
    );
    assert(
      noticeUrl?.protocol === 'https:' &&
        ['apply.lh.or.kr', 'www.i-sh.co.kr'].includes(noticeUrl.hostname),
      '공식 모집공고 주소가 필요해요.',
    );
    if (noticeUrl.hostname === 'apply.lh.or.kr')
      assert(
        noticeUrl.searchParams.get('panId') === plan.noticeId,
        '공고 번호와 원문 주소가 다릅니다.',
      );
  } else
    assert(
      plan.noticeId == null && plan.drawing == null && plan.noticeUrl == null,
      '체험 템플릿에 공식 공고를 연결하지 않아요.',
    );
  const s = plan.structure;
  assert(
    s &&
      Array.isArray(s.outline) &&
      s.outline.length >= 4 &&
      s.outline.length <= 100 &&
      s.outline.every(
        (p) => point(p) && p[0] >= 0 && p[0] <= plan.width && p[1] >= 0 && p[1] <= plan.depth,
      ),
    '외곽선을 확인해 주세요.',
  );
  assert(
    s.outline.every((p, i) => {
      const q = s.outline[(i + 1) % s.outline.length];
      return p[0] === q[0] || p[1] === q[1];
    }),
    '직각 외곽선을 사용해 주세요.',
  );
  assert(
    box(s.placement) && placementInside(s.placement, s.outline),
    '가구 배치 영역이 집 바깥으로 나와요.',
  );
  for (const key of ['floors', 'fixed', 'clearances']) {
    assert(Array.isArray(s[key]), key + ' 목록이 필요해요.');
    assert(
      s[key].every((v) => typeof v.id === 'string' && box(v.box)),
      key + ' 좌표·크기를 확인해 주세요.',
    );
    assert(new Set(s[key].map((v) => v.id)).size === s[key].length, key + ' ID가 겹쳐요.');
  }
  assert(
    s.floors.every((v) => ['wood', 'tile'].includes(v.finish)),
    '바닥 재질을 확인해 주세요.',
  );
  assert(
    s.fixed.every(
      (v) =>
        ['equipment', 'hatch', 'cabinet'].includes(v.material) &&
        typeof v.name === 'string' &&
        typeof v.collision === 'boolean',
    ),
    '고정 설비 정보를 확인해 주세요.',
  );
  assert(
    s.clearances.every((v) => typeof v.name === 'string'),
    '출입구 여유 공간 이름이 필요해요.',
  );
  assert(
    Array.isArray(s.walls) &&
      s.walls.every((w) => Array.isArray(w) && w.length >= 2 && w.every(point)),
    '벽 좌표를 확인해 주세요.',
  );
  const r = s.placement;
  assert(
    !s.walls.some((w) =>
      w.slice(1).some((b, i) => {
        const a = w[i];
        if (a[0] === b[0])
          return (
            a[0] > r.x &&
            a[0] < r.x + r.w &&
            Math.min(Math.max(a[1], b[1]), r.y + r.d) > Math.max(Math.min(a[1], b[1]), r.y)
          );
        if (a[1] === b[1])
          return (
            a[1] > r.y &&
            a[1] < r.y + r.d &&
            Math.min(Math.max(a[0], b[0]), r.x + r.w) > Math.max(Math.min(a[0], b[0]), r.x)
          );
        return true;
      }),
    ),
    '벽이 주 배치 구역을 가로질러요. 배치 구역을 나눠 별도 지원해야 해요.',
  );
  assert(
    Array.isArray(s.doors) &&
      s.doors.every(
        (v) =>
          point(v.hinge) &&
          point(v.leaf) &&
          point(v.arc?.end) &&
          (v.arc.control
            ? point(v.arc.control)
            : finite(v.arc.radius) && v.arc.radius > 0 && [0, 1].includes(v.arc.sweep)) &&
          (!v.gap ||
            (point(v.gap.from) && point(v.gap.to) && finite(v.gap.width) && v.gap.width > 0)),
      ),
    '문 좌표를 확인해 주세요.',
  );
  assert(
    Array.isArray(s.windows) && s.windows.every((v) => [v.x, v.y, v.w].every(finite) && v.w > 0),
    '창 좌표를 확인해 주세요.',
  );
  assert(
    Array.isArray(s.symbols) &&
      s.symbols.every((v) =>
        v.kind === 'hob'
          ? [v.x, v.y, v.r].every(finite) && v.r > 0
          : v.kind === 'basin' && box(v.box) && finite(v.radius) && v.radius >= 0,
      ),
    '설비 기호를 확인해 주세요.',
  );
  assert(
    Array.isArray(s.labels) &&
      s.labels.every((v) => finite(v.x) && finite(v.y) && typeof v.name === 'string'),
    '공간 이름을 확인해 주세요.',
  );
  if (s.editorRooms !== undefined) {
    assert(
      Array.isArray(s.editorRooms) && s.editorRooms.length >= 1 && s.editorRooms.length <= 12,
      '편집용 공간 목록을 확인해 주세요.',
    );
    const ids = new Set(s.editorRooms.map((r) => r.id));
    assert(
      ids.size === s.editorRooms.length &&
        s.editorRooms.every(
          (r) =>
            typeof r.id === 'string' &&
            typeof r.name === 'string' &&
            ['studio', 'kitchen', 'bathroom', 'living', 'bedroom', 'entry'].includes(r.type) &&
            box(r.box) &&
            r.box.w >= 100 &&
            r.box.d >= 100 &&
            placementInside(r.box, s.outline),
        ),
      '편집용 공간 좌표·종류를 확인해 주세요.',
    );
    assert(
      ids.has('living') &&
        ids.has('bathroom') &&
        ids.has('balcony') &&
        s.editorRooms[0].id === 'living' &&
        ['x', 'y', 'w', 'd'].every((k) => s.editorRooms[0].box[k] === s.placement[k]),
      '주 배치 공간의 치수를 보존해 주세요.',
    );
    assert(
      Array.isArray(s.editorLinks) &&
        s.editorLinks.every(
          (d) =>
            Array.isArray(d.rooms) &&
            d.rooms.length === 2 &&
            d.rooms[0] !== d.rooms[1] &&
            d.rooms.every((id) => ids.has(id)) &&
            finite(d.width) &&
            d.width >= 0.6 &&
            d.width <= 1.2 &&
            (d.offset === undefined || finite(d.offset)),
        ),
      '편집용 연결 문을 확인해 주세요.',
    );
  }
  return plan;
}

export function housingStorageKey(plan) {
  return plan.storageKey || 'room-ggu-housing-layout-v1-' + encodeURIComponent(plan.id);
}
export function housingPlanCatalog(plans) {
  plans.forEach(validateHousingPlan);
  assert(new Set(plans.map((p) => p.id)).size === plans.length, '도면 ID가 겹쳐요.');
  assert(
    new Set(
      plans.map((p) =>
        JSON.stringify([p.sourceKind, p.noticeId || p.complexId, p.type, p.variant]),
      ),
    ).size === plans.length,
    '같은 공고·주택형·변형이 중복 등록됐어요.',
  );
  assert(new Set(plans.map(housingStorageKey)).size === plans.length, '저장 키가 겹쳐요.');
  return plans;
}
export const planSourceLabel = (plan) =>
  plan.sourceKind === 'official-drawing' ? '공식 도면 기반' : '유형 체험 템플릿';
export const polylinePath = (points, close = false) =>
  points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ') + (close ? ' Z' : '');
export function doorPath(door) {
  const start = polylinePath([door.hinge, door.leaf]);
  return door.arc.control
    ? start + ` M ${door.leaf.join(' ')} Q ${door.arc.control.join(' ')} ${door.arc.end.join(' ')}`
    : start +
        ` A ${door.arc.radius} ${door.arc.radius} 0 0 ${door.arc.sweep} ${door.arc.end.join(' ')}`;
}

// 좌우 반전은 숫자 좌표만 바꾼다. 실제 세대의 변형 여부는 별도로 확인해야 한다.
export function mirrorHousingStructure(structure, width) {
  const s = structuredClone(structure),
    flip = (p) => [width - p[0], p[1]],
    flipBox = (b) => ({ ...b, x: width - b.x - b.w });
  s.outline = s.outline.map(flip);
  s.placement = flipBox(s.placement);
  for (const key of ['floors', 'fixed', 'clearances'])
    s[key] = s[key].map((v) => ({ ...v, box: flipBox(v.box) }));
  if (s.editorRooms) {
    s.editorLinks = s.editorLinks.map((d) => {
      const [a, b] = d.rooms.map((id) => s.editorRooms.find((r) => r.id === id).box);
      const horizontal = Math.abs(a.y + a.d - b.y) < 0.01 || Math.abs(b.y + b.d - a.y) < 0.01;
      return horizontal && d.offset !== undefined ? { ...d, offset: -d.offset } : d;
    });
    s.editorRooms = s.editorRooms.map((r) => ({ ...r, box: flipBox(r.box) }));
  }
  s.walls = s.walls.map((w) => w.map(flip));
  s.doors = s.doors.map((v) => ({
    ...v,
    hinge: flip(v.hinge),
    leaf: flip(v.leaf),
    arc: v.arc.control
      ? { ...v.arc, control: flip(v.arc.control), end: flip(v.arc.end) }
      : { ...v.arc, sweep: 1 - v.arc.sweep, end: flip(v.arc.end) },
    ...(v.gap ? { gap: { ...v.gap, from: flip(v.gap.from), to: flip(v.gap.to) } } : {}),
  }));
  s.windows = s.windows.map((v) => ({ ...v, x: width - v.x - v.w }));
  s.symbols = s.symbols.map((v) =>
    v.box ? { ...v, box: flipBox(v.box) } : { ...v, x: width - v.x },
  );
  s.labels = s.labels.map((v) => ({ ...v, x: width - v.x }));
  return s;
}
