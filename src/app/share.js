import { validateState, spaces, newId } from '../data.js';
import { TYPES, ROOM_TYPES } from '../catalog.js';
import { validRoomDim } from '../room-limits.js';

export const PUBLIC_SHARE_URL = 'https://jinusong.github.io/room-ggu/';
export const MAX_SHARE_HASH_LENGTH = 32000;
export const MAX_SHARE_BYTES = 256000;
const INVALID = '배치 링크가 올바르지 않아요. 보낸 사람에게 링크를 다시 받아 주세요.';
const TOO_LARGE = '배치가 커서 링크에 담기 어려워요. 배치 파일로 저장해 공유해 주세요.';
const UNSUPPORTED =
  '이 브라우저에서는 배치 링크를 열 수 없어요. 최신 브라우저나 배치 파일을 이용해 주세요.';
const ROOM_KEYS = ['type', 'w', 'd', 'h', 'wallColor', 'floorColor', 'windows'];
const SPACE_KEYS = ['roomId', 'name', 'room', 'items'];
const ITEM_KEYS = ['id', 'name', 'type', 'color', 'dims', 'x', 'z', 'angle'];
const DOOR_FLAGS = ['closed', 'flip', 'open'];
const ENTRY_FLAGS = ['flip', 'closed', 'draft', 'widthSet', 'positionSet'];
const WALLS = ['back', 'right', 'front', 'left'];
const fail = () => {
  throw Error(INVALID);
};
const number = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const color = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const text = (v) =>
  typeof v === 'string' &&
  v.length <= 100 &&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);
const roomId = (v) => typeof v === 'string' && /^r(?:[1-9]|1[0-2])$/.test(v);
function object(v, required, optional = []) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail();
  if (required.some((k) => !Object.hasOwn(v, k))) fail();
  const allowed = new Set([...required, ...optional]);
  if (Object.keys(v).some((k) => !allowed.has(k))) fail();
}
function array(v, max) {
  if (!Array.isArray(v) || v.length > max) fail();
}
function flags(v, keys) {
  for (const k of keys) if (Object.hasOwn(v, k) && typeof v[k] !== 'boolean') fail();
}
const pickFlags = (v, keys) =>
  Object.fromEntries(keys.filter((k) => v[k] === true).map((k) => [k, true]));

// Construct the wire payload field by field. In particular, identifiers may contain
// private labels, so replace them instead of copying them along with the geometry.
export function shareLayout(state) {
  const safe = validateState(state);
  const list = spaces(safe);
  const ids = new Map(list.map((r, i) => [r.roomId, `r${i + 1}`]));
  const copySpace = (r) => ({
    roomId: ids.get(r.roomId),
    name: r.name,
    room: {
      ...Object.fromEntries(ROOM_KEYS.filter((k) => k !== 'windows').map((k) => [k, r.room[k]])),
      windows: r.room.windows.map((w, i) => ({
        id: `w${i + 1}`,
        wall: w.wall,
        offset: w.offset,
        width: w.width,
        height: w.height,
        sill: w.sill,
      })),
    },
    items: r.items.map((a, i) => ({
      id: `i${i + 1}`,
      name: a.name,
      type: a.type,
      color: a.color,
      dims: [...a.dims],
      x: a.x,
      z: a.z,
      angle: a.angle,
      ...(a.origin === 'home' ? { origin: 'home' } : {}),
    })),
  });
  const active = copySpace(safe);
  const plan = safe.floorplan;
  const layout = {
    version: 5,
    ...active,
    roomOrder: list.map((r) => ids.get(r.roomId)),
    otherRooms: safe.otherRooms.map(copySpace),
    floorplan: {
      positions: Object.fromEntries(
        list.map((r) => [
          ids.get(r.roomId),
          {
            x: plan.positions[r.roomId].x,
            z: plan.positions[r.roomId].z,
          },
        ]),
      ),
      ...(plan.doors?.length
        ? {
            doors: plan.doors.map((d) => ({
              rooms: d.rooms.map((id) => ids.get(id)),
              ...(d.offset !== undefined ? { offset: d.offset } : {}),
              ...(d.width !== undefined ? { width: d.width } : {}),
              ...pickFlags(d, DOOR_FLAGS),
            })),
          }
        : {}),
      ...(plan.entrances?.length
        ? {
            entrances: plan.entrances.map((d) => ({
              roomId: ids.get(d.roomId),
              wall: d.wall,
              width: d.width,
              offset: d.offset,
              ...pickFlags(d, ENTRY_FLAGS),
            })),
          }
        : {}),
    },
  };
  validateShareLayout(layout);
  return layout;
}

// This is deliberately stricter than file import: unknown fields are rejected,
// collections are bounded, and no user supplied prose becomes a dimension source.
export function validateShareLayout(v) {
  object(v, ['version', ...SPACE_KEYS, 'roomOrder', 'otherRooms', 'floorplan']);
  if (v.version !== 5) fail();
  array(v.otherRooms, 11);
  const list = [v, ...v.otherRooms];
  const ids = new Set();
  for (const [index, r] of list.entries()) {
    if (index) object(r, SPACE_KEYS);
    if (!roomId(r.roomId) || ids.has(r.roomId) || !text(r.name)) fail();
    ids.add(r.roomId);
    object(r.room, ROOM_KEYS);
    if (
      typeof r.room.type !== 'string' ||
      !Object.hasOwn(ROOM_TYPES, r.room.type) ||
      !['w', 'd', 'h'].every((k) => validRoomDim(k, r.room[k])) ||
      !color(r.room.wallColor) ||
      !color(r.room.floorColor)
    )
      fail();
    array(r.room.windows, 8);
    const windowIds = new Set();
    for (const w of r.room.windows) {
      object(w, ['id', 'wall', 'offset', 'width', 'height', 'sill']);
      if (
        !/^w[1-8]$/.test(w.id) ||
        windowIds.has(w.id) ||
        !WALLS.includes(w.wall) ||
        !['offset', 'width', 'height', 'sill'].every((k) => number(w[k], 0, 15))
      )
        fail();
      windowIds.add(w.id);
    }
    array(r.items, 100);
    const itemIds = new Set();
    for (const a of r.items) {
      object(a, ITEM_KEYS, ['origin']);
      if (
        typeof a.id !== 'string' ||
        !/^i(?:[1-9]\d?|100)$/.test(a.id) ||
        itemIds.has(a.id) ||
        !text(a.name) ||
        typeof a.type !== 'string' ||
        !Object.hasOwn(TYPES, a.type) ||
        !color(a.color)
      )
        fail();
      itemIds.add(a.id);
      array(a.dims, 3);
      if (
        a.dims.length !== 3 ||
        !a.dims.every((n) => number(n, 1, 1500)) ||
        ![a.x, a.z].every((n) => number(n, -100, 100)) ||
        !number(a.angle, 0, 360) ||
        (Object.hasOwn(a, 'origin') && a.origin !== 'home')
      )
        fail();
    }
  }
  array(v.roomOrder, 12);
  if (
    v.roomOrder.length !== ids.size ||
    new Set(v.roomOrder).size !== ids.size ||
    v.roomOrder.some((id) => !ids.has(id))
  )
    fail();
  object(v.floorplan, ['positions'], ['doors', 'entrances']);
  object(v.floorplan.positions, [...ids]);
  for (const p of Object.values(v.floorplan.positions)) {
    object(p, ['x', 'z']);
    if (![p.x, p.z].every((n) => number(n, -200, 200))) fail();
  }
  const pairs = new Set();
  if (v.floorplan.doors !== undefined) {
    array(v.floorplan.doors, 66);
    for (const d of v.floorplan.doors) {
      object(d, ['rooms'], ['offset', 'width', ...DOOR_FLAGS]);
      array(d.rooms, 2);
      if (d.rooms.length !== 2 || d.rooms[0] === d.rooms[1] || d.rooms.some((id) => !ids.has(id)))
        fail();
      const key = [...d.rooms].sort().join(':');
      if (pairs.has(key)) fail();
      pairs.add(key);
      flags(d, DOOR_FLAGS);
      if (
        (d.offset !== undefined && !number(d.offset, -30, 30)) ||
        (d.width !== undefined && !number(d.width, 0.6, 1.2)) ||
        (d.open && (d.offset !== undefined || d.width !== undefined || d.flip !== undefined))
      )
        fail();
    }
  }
  if (v.floorplan.entrances !== undefined) {
    array(v.floorplan.entrances, 12);
    const entrances = new Set();
    for (const d of v.floorplan.entrances) {
      object(d, ['roomId', 'wall', 'width', 'offset'], ENTRY_FLAGS);
      if (
        !ids.has(d.roomId) ||
        entrances.has(d.roomId) ||
        !WALLS.includes(d.wall) ||
        !number(d.width, 0.6, 1.2) ||
        !number(d.offset, -30, 30)
      )
        fail();
      entrances.add(d.roomId);
      flags(d, ENTRY_FLAGS);
    }
  }
  const state = validateState(v);
  state.view = '2d';
  state.scope = 'house';
  for (const r of [state, ...state.otherRooms]) {
    r.room.sources = { w: '불러온 치수', d: '불러온 치수', h: '불러온 치수' };
    for (const a of r.items) a.sources = ['불러온 치수', '불러온 치수', '불러온 치수'];
  }
  return state;
}

export function shareBaseURL(url = globalThis.location?.href) {
  // A link made in a local preview or a downloaded copy must open the public app.
  // Queries may contain debug options or unrelated input, so never propagate them.
  try {
    const current = new URL(url);
    if (
      current.origin === 'https://jinusong.github.io' &&
      /^\/room-ggu\/(?:index\.html)?$/.test(current.pathname)
    ) {
      current.search = '';
      current.hash = '';
      current.pathname = '/room-ggu/';
      return current.href;
    }
  } catch {
    /* Use the public root for file paths and missing location as well. */
  }
  return PUBLIC_SHARE_URL;
}

function uniqueLayoutIds(state) {
  const list = [state, ...state.otherRooms];
  const ids = new Map(list.map((r) => [r.roomId, newId()]));
  const plan = state.floorplan;
  plan.positions = Object.fromEntries(
    Object.entries(plan.positions).map(([id, at]) => [ids.get(id), at]),
  );
  for (const d of plan.doors || []) d.rooms = d.rooms.map((id) => ids.get(id));
  for (const d of plan.entrances || []) d.roomId = ids.get(d.roomId);
  state.roomOrder = state.roomOrder.map((id) => ids.get(id));
  for (const r of list) {
    r.roomId = ids.get(r.roomId);
    for (const a of r.items) a.id = newId();
    for (const w of r.room.windows) w.id = newId();
  }
  return state;
}
const base64 = (bytes) => {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
async function boundedBytes(stream, limit) {
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    reader.cancel().catch(() => {});
  }, 8000);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (expired) throw Error('링크를 준비하는 시간이 길어졌어요. 닫은 뒤 다시 열어 주세요.');
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw Error(TOO_LARGE);
      }
      chunks.push(value);
    }
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function createShareURL(state, { url } = {}) {
  if (typeof CompressionStream === 'undefined') throw Error(UNSUPPORTED);
  const data = new TextEncoder().encode(
    JSON.stringify({ shareVersion: 1, layout: shareLayout(state) }),
  );
  if (data.byteLength > MAX_SHARE_BYTES) throw Error(TOO_LARGE);
  const compressed = await boundedBytes(
    new Blob([data]).stream().pipeThrough(new CompressionStream('gzip')),
    MAX_SHARE_HASH_LENGTH,
  );
  const hash = '#layout=v1.' + base64(compressed);
  if (hash.length > MAX_SHARE_HASH_LENGTH) throw Error(TOO_LARGE);
  return shareBaseURL(url) + hash;
}

export async function decodeShareHash(hash) {
  if (typeof hash !== 'string' || hash.length > MAX_SHARE_HASH_LENGTH)
    throw Error(hash?.length > MAX_SHARE_HASH_LENGTH ? TOO_LARGE : INVALID);
  const match = /^#layout=v1\.([A-Za-z0-9_-]+)$/.exec(hash);
  if (!match || match[1].length % 4 === 1) fail();
  if (typeof DecompressionStream === 'undefined') throw Error(UNSUPPORTED);
  let data;
  try {
    const binary = atob(match[1].replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    if (base64(bytes) !== match[1]) fail();
    data = await boundedBytes(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
      MAX_SHARE_BYTES,
    );
  } catch (error) {
    if (error.message === TOO_LARGE) throw error;
    throw Error(INVALID);
  }
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    object(value, ['shareVersion', 'layout']);
    if (value.shareVersion !== 1) fail();
    return uniqueLayoutIds(validateShareLayout(value.layout));
  } catch {
    throw Error(INVALID);
  }
}
