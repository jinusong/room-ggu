// 1인칭에서 새로 드는 가구. 아래 칸 1~6은 고정, 7~9는 '가구 찾기'로 최근에 고른 가구다.
// 가구 찾기는 2D '가구 고르기'와 같은 카탈로그(TYPES)와 검색을 쓴다.
import { TYPES, CATEGORIES } from '../catalog.js';
import { catalogMatches } from '../estimator.js';
import { activityTypes } from './purpose.js';
import { pickById } from './start-plans.js';

// 시작 창의 기본 가구와 같은 크기다.
export const HOTBAR = ['bed-single', 'desk', 'chair', 'wardrobe', 'sofa', 'rug'];
export const RECENT_MAX = 3;
export const SLOT_COUNT = HOTBAR.length + RECENT_MAX;
const RECENT_KEY = 'room-ggu-walk-recent';

// 유형 기본 크기와 같은 규격을 먼저 고른다. 없으면 첫 규격.
export function defaultPreset(type) {
  const t = TYPES[type];
  const i = t.presets.findIndex((p) => p.dims.every((v, n) => v === t.dims[n]));
  return i < 0 ? 0 : i;
}

// 카탈로그 규격 하나를 1인칭에서 들 수 있는 가구로 만든다. 이름은 2D 가구 고르기와 같이 유형 이름이다.
export function typePick(type, index = defaultPreset(type)) {
  const t = TYPES[type],
    p = t?.presets[index];
  if (!p) return null;
  return {
    key: `${type}:${p.label}`,
    type,
    name: t.name,
    label: p.label,
    dims: [...p.dims],
    sources: p.dims.map(() => `사용자 선택(${p.label})`),
  };
}

// 바라본 가구를 하나 더 든다. 집 옵션 표시는 옮기지 않는다(새로 놓는 것은 가져갈 가구다).
export function copyPick(item) {
  if (!item || !Object.hasOwn(TYPES, item.type)) return null;
  return {
    key: `copy:${item.id}`,
    type: item.type,
    name: item.name,
    label: '같은 가구',
    dims: [...item.dims],
    color: item.color,
    sources: [...(item.sources || [])],
    copy: true,
  };
}

export const slotPick = (slot, recent = []) =>
  slot < HOTBAR.length ? pickById(HOTBAR[slot]) : recent[slot - HOTBAR.length] || null;

// 최근 고른 가구는 앞에 넣고 같은 규격은 하나만 남긴다.
export function addRecent(recent, pick) {
  if (!pick?.key || pick.copy) return recent;
  return [pick, ...recent.filter((p) => p.key !== pick.key)].slice(0, RECENT_MAX);
}

export function loadRecent(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(RECENT_KEY) || '[]');
    return (Array.isArray(raw) ? raw : [])
      .map((r) => {
        if (!Object.hasOwn(TYPES, r?.type)) return null;
        const i = TYPES[r.type].presets.findIndex((p) => p.label === r.label);
        return i < 0 ? null : typePick(r.type, i);
      })
      .filter(Boolean)
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export function saveRecent(recent, storage = globalThis.localStorage) {
  try {
    storage?.setItem(
      RECENT_KEY,
      JSON.stringify(recent.map((p) => ({ type: p.type, label: p.label }))),
    );
  } catch {
    // 저장소를 쓸 수 없으면 이번 방문 동안만 기억한다.
  }
}

// 분류를 가리키는 말. 가구 이름이 아니라 누가·어디서 쓰는지로 찾을 때 그 분류를 뒤에 붙여 보여 준다.
// 상담의 가구 별칭(estimator.js)은 문장 해석에도 쓰여서 여기서만 넓힌다.
const CATEGORY_WORDS = {
  pet: /고양이|냥|강아지|반려|펫|애완|햄스터|토끼|물고기/,
  kids: /아기|아이|유아|육아|어린이/,
  fitness: /운동|헬스|홈트|취미/,
  plant: /식물|화분|나무|초록|가드닝/,
  appliance: /가전|전자/,
  bath: /욕실|화장실|목욕/,
  kitchen: /주방|부엌|요리/,
  storage: /수납|정리/,
  work: /재택|공부|사무/,
};
const flat = (v) => String(v).normalize('NFKC').toLowerCase().replace(/\s/g, '');

// 가구 찾기 검색. 이름·별칭·규격 이름과 용도(예: 독서)로 먼저 찾고, 분류 이름이나 분류를 가리키는 말(예: 고양이)에
// 맞으면 그 분류의 나머지 가구를 뒤에 붙인다.
export function findTypes(query = '', category = 'all') {
  const q = String(query).trim();
  const uses = q ? activityTypes(q) : [];
  const inCat = (k) => category === 'all' || TYPES[k].category === category;
  const keys = Object.keys(TYPES).filter(inCat);
  const direct = keys.filter((k) => catalogMatches(k, q) || uses.includes(k));
  if (!q) return direct;
  const cats = Object.keys(CATEGORIES).filter(
    (c) => c !== 'all' && (flat(CATEGORIES[c]).includes(flat(q)) || CATEGORY_WORDS[c]?.test(q)),
  );
  const more = keys.filter((k) => cats.includes(TYPES[k].category) && !direct.includes(k));
  return [...direct, ...more];
}

export const FINDER_CATEGORIES = CATEGORIES;
export const PRESET_TOTAL = Object.values(TYPES).reduce((n, t) => n + t.presets.length, 0);
