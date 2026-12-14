// 앱 상태와 동작. 대화 한 줄기(thread)가 모든 공간에 이어지고,
// 각 턴은 상태 변경 내역(receipt)과 그 순간에 필요한 컴포넌트(surfaces)를 가진다.
import { TYPES, ROOM_TYPES, makeRoom } from '../catalog.js';
import { eyeHeight } from './walk.js';
import { addRecent, loadRecent, saveRecent, slotPick, SLOT_COUNT, HOTBAR } from './walk-picks.js';
import {
  exampleState,
  freshState,
  validateState,
  makeItem,
  layoutWarnings,
  spaces,
  DEFAULT_SOURCE,
} from '../data.js';
import { validateSurfaceSpec, SURFACE_KINDS } from '../ui-schema.js';
import { DESKTOP_WIDTH } from '../ui-input.js';
import { runAI, stopAI, interruptAI, onAIStatus, imageData } from '../ai.js';
import * as ops from './ops.js';
import { purposeGroups } from './purpose.js';
import {
  keepAction,
  offerFurniture,
  purposeDraft,
  planTurn,
  unsupportedSpacePlan,
} from './planner.js';
import {
  appliedSize,
  followupSize,
  namedEdit,
  photoCaption,
  requestedText,
  roomNameSpan,
} from './consult-context.js';
import { furnitureMentions } from '../estimator.js';
import { planFromModel } from './interpret.js';
import {
  parseRoomDimensions,
  roomMentions,
  spaceFollowup,
  spaceTypeAnswer,
} from '../room-consult.js';
import { photoCandidates, PHOTO_CONFIDENT } from './photo.js';
import { josa, dimsText } from './text.js';
import { parseComparisonCommand, avatarLayout, poseAccepts, standAt } from '../avatar.js';
import { doorLinks as connections, OUTSIDE } from '../floorplan.js';
import { designRequest, readDesign, templateDesign, THEMES } from './design.js';
import {
  TEXT_MODELS,
  DEFAULT_TEXT_MODEL,
  textModel,
  modelName,
  downloadSize,
  parseProgress,
  explainLoadError,
  modelMissing,
  handheld,
} from './models.js';
import { validRoomDim } from '../room-limits.js';
import { FURNITURE_SETS, setPicks } from './start-plans.js';
export { modelName, TEXT_MODELS };

export const KEY = 'room-ggu-v2';
export const THREAD_KEY = 'room-ggu-thread-v1';
const COMPARE_KEY = 'room-ggu-layout-a-v1';
const VISION_KEY = 'room-ggu-vision-device';
const ACTIONS = new Set([
  'place',
  'place-all',
  'catalog',
  'photo',
  'tool',
  'relocate',
  'clear-target',
  'confirm-use',
  'draft',
]);
const FALLBACKS = [
  'loading',
  'off',
  'unsupported',
  'error',
  'timeout',
  'invalid',
  'cancelled',
  'model-chat',
];
const MAX_TURNS = 80;
let seq = 0;

// 저장본을 읽는다. v4 이하에서 온 것이면 화장실 설비·기본 이름·겹친 공간을 한 번 손본다.
const floorplanView = (state) => Object.assign(state, { scope: 'house', view: '2d' });
function loadState(raw) {
  const state = validateState(raw);
  if (raw.version < 5) ops.migrateLegacy(state);
  return floorplanView(state);
}
let readError = false;
let initial = floorplanView(exampleState());
// 저장본이 없는 첫 방문이면 인트로를 띄우고 거기서 '룸 꾸미기 시작'을 누르면 시작 창을 연다.
// 모델 설정 링크(?model=)나 예전 첫 화면의 '내 방 꾸미기' 링크(?editor=free)로 들어온 사람은
// 바로 편집기를 쓴다. ?intro는 저장본이 있어도 인트로를 연다.
let firstVisit = false;
let introParam = false;
try {
  const params = new URLSearchParams(location.search);
  introParam = params.has('intro');
  const raw = localStorage.getItem(KEY);
  if (raw) initial = loadState(JSON.parse(raw));
  else firstVisit = !params.has('model') && !params.has('editor');
} catch {
  readError = true;
}

export const app = {
  state: initial,
  thread: [],
  draft: null,
  // 한 문장에서 가구를 여럿 말했을 때 차례를 기다리는 초안. 앞의 초안을 놓으면 다음 것이 뜬다.
  queue: [],
  design: null,
  selected: null,
  target: { type: 'room' },
  photo: null,
  photoLoading: false,
  photoError: '',
  fileLoading: false,
  fileError: '',
  ai: {
    // text: off | loading | ready | error | unsupported. 기본은 켜짐이며 bootModel()이 자동으로 준비한다.
    text: 'off',
    why: '',
    model: null,
    choice: DEFAULT_TEXT_MODEL,
    vision: 'off',
    device: 'webgpu',
    progress: 0,
    label: '',
    error: '',
    visionLabel: '',
    visionProgress: 0,
    visionError: '',
    // 내려받기 안내: task는 text|vision, phase는 connect|fetch|init|done|error.
    download: null,
    downloads: { text: null, vision: null },
  },
  busy: null,
  modelSeq: 0,
  view: {
    sheet: 'half',
    collapsed: false,
    preview: null,
    keepThreadPositionFor: null,
    avatarBar: false,
    door: null,
    doorList: false,
    roomEditor: false,
    addSide: null,
    // 3D로 보는 중인지, 그중 고른 방 하나만 띄워 가구를 편집하는 중인지. 저장하지 않는다.
    three: false,
    threeRoom: false,
    // 1인칭으로 걷는 중이면 { pose, seat, eye, stand, room, locked, note }. 저장하지 않는다.
    walk: null,
    ghostRoom: null,
    // 위쪽 모델 아일랜드를 펼쳐 둘지. 처음 내려받을 때와 실패했을 때만 저절로 펼친다.
    downloadOpen: false,
    downloadAuto: false,
    // 휴대 기기에서 모델을 받기 전에 띄우는 물음. { name, mb }
    modelAsk: null,
    toast: null,
    menu: null,
    // 첫 화면 인트로. { returning }은 저장본이 있는 사람이 다시 연 경우다.
    intro: firstVisit || introParam ? { returning: !firstVisit } : null,
    // 시작 창(평수 템플릿·방 개수·평면도 사진)을 띄웠는지
    start: false,
    inspecting: false,
    sharing: false,
    saveStatus: '이 기기에 저장됨',
  },
  history: [],
  future: [],
  scenes: { house: null, three: null, tags: null },
  rev: 0,
  readError,
};
try {
  app.ai.device = localStorage.getItem(VISION_KEY) === 'wasm' ? 'wasm' : 'webgpu';
  app.ai.choice = textModel(localStorage.getItem('room-ggu-model-choice')).key;
} catch {}

const subs = new Set();
export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
export function emit(kind) {
  if (app.selected && !app.state.items.some((item) => item.id === app.selected)) {
    app.selected = null;
    app.view.preview = null;
  }
  if (app.target.type === 'item' && !subject())
    app.target = app.draft ? { type: 'draft' } : { type: 'room' };
  app.rev++;
  for (const fn of subs) fn(kind);
}

let toastTimer;
const hideToast = () => {
  clearTimeout(toastTimer);
  app.view.toast = null;
  emit();
};
export function toast(text) {
  app.view.toast = { text, at: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4200);
  emit();
}
// 알림 위에 포인터를 올리거나 누르고 있는 동안에는 사라지지 않게 멈추고, 떼면 조금 뒤에 닫는다.
export function holdToast() {
  clearTimeout(toastTimer);
}
export function releaseToast() {
  if (!app.view.toast) return;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 2000);
}
export function dismissToast() {
  if (app.view.toast) hideToast();
}

// ---------- 저장 ----------
export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(savedLayout()));
    app.view.saveStatus = '이 기기에 저장됨';
  } catch {
    app.view.saveStatus = '자동 저장 불가, 파일로 저장해 주세요';
  }
  saveThread();
}
function cleanText(v, n) {
  return typeof v === 'string' ? v.slice(0, n) : '';
}
function restoreToolTarget(target, roomId) {
  if (target.roomId || target.type === 'draft') return target;
  if (target.type === 'item') {
    const rooms = spaces(app.state);
    // 이전 기록에서 초안을 다른 방에 놓았으면 실제 가구가 있는 방을 찾는다.
    if (!roomId || rooms.some((r) => r.roomId === roomId)) {
      const owners = rooms.filter((r) => r.items.some((item) => item.id === target.id));
      if (owners.length === 1) roomId = owners[0].roomId;
    }
    if (!roomId) return { type: 'room' };
  }
  return roomId ? { ...target, roomId } : target;
}
function sanitizeTurn(t) {
  if (!t || !['user', 'assistant', 'event'].includes(t.role)) return null;
  const turn = {
    id: cleanText(t.id, 40) || turnId(),
    role: t.role,
    text: cleanText(t.text, 2000),
    roomId: cleanText(t.roomId, 100),
  };
  if (t.role === 'user') {
    if (t.action) turn.action = true;
    if (t.photo || t.hadPhoto) turn.hadPhoto = true;
  }
  if (t.role === 'assistant') {
    if (t.status === 'thinking' || (!turn.text && !t.surfaces?.length)) {
      return {
        ...turn,
        text: '이전 상담이 중간에 멈췄어요. 요청을 다시 보내 주세요.',
        engine: 'app',
        status: 'done',
      };
    }
    turn.engine = ['rule', 'gemma', 'qwen', 'siglip', 'app'].includes(t.engine) ? t.engine : 'rule';
    turn.uiBy = t.uiBy === 'user' ? 'user' : undefined;
    turn.fallback = FALLBACKS.includes(t.fallback) ? t.fallback : undefined;
    turn.fixes = (Array.isArray(t.fixes) ? t.fixes : [])
      .slice(0, 6)
      .map((f) => cleanText(f, 80))
      .filter(Boolean);
    turn.note = cleanText(t.note, 300) || undefined;
    if (t.spaceRequest) {
      turn.spaceRequest = cleanText(t.spaceRequest, 1500);
      turn.spaceAnchor = cleanText(t.spaceAnchor, 100) || undefined;
      if (Object.hasOwn(ops.SIDES, t.spaceSide)) turn.spaceSide = t.spaceSide;
      if (Array.isArray(t.spaceAnchors))
        turn.spaceAnchors = t.spaceAnchors.slice(0, 12).map((id) => cleanText(id, 100));
      const choice = spaceTypeAnswer(cleanText(t.spaceChoice, 40));
      if (choice) turn.spaceChoice = choice.name;
      const dims = Object.fromEntries(
        ['w', 'd', 'h'].flatMap((key) => {
          const n = t.spaceDims?.[key];
          return validRoomDim(key, n) ? [[key, n]] : [];
        }),
      );
      if (Object.keys(dims).length) turn.spaceDims = dims;
    }
    turn.tone = t.tone === 'error' ? 'error' : undefined;
    turn.photoScores = cleanText(t.photoScores, 120) || undefined;
    turn.surfaces = (Array.isArray(t.surfaces) ? t.surfaces : [])
      .slice(0, 4)
      .map(validateSurfaceSpec)
      .filter(Boolean)
      .map((s) => ({
        ...s,
        id: s.id || turnId(),
        target: restoreToolTarget(s.target, turn.roomId),
      }));
    turn.receipt = (Array.isArray(t.receipt) ? t.receipt : []).slice(0, 12).map((r) => ({
      label: cleanText(r?.label, 30),
      from: cleanText(r?.from, 40) || undefined,
      to: cleanText(r?.to, 60),
      swatch: /^#[0-9a-f]{6}$/i.test(r?.swatch || '') ? r.swatch : undefined,
      tag: cleanText(r?.tag, 30) || undefined,
    }));
    turn.suggestions = (Array.isArray(t.suggestions) ? t.suggestions : [])
      .slice(0, 5)
      .map((s) => ({
        label: cleanText(s?.label, 30),
        text: cleanText(s?.text, 200) || undefined,
        action: ACTIONS.has(s?.action) ? s.action : undefined,
        arg: typeof s?.arg === 'string' ? s.arg.slice(0, 40) : undefined,
        photoId: cleanText(s?.photoId, 40) || undefined,
        itemId: cleanText(s?.itemId, 100) || undefined,
        primary: !!s?.primary,
      }))
      .filter((s) => s.label && (s.text || s.action) && (s.itemId || s.text !== '90도 돌려줘'));
    const rec = t.confirmation || t.recommendation;
    if (rec && Array.isArray(rec.types) && typeof rec.text === 'string') {
      const types = [
        ...new Set(rec.types.filter((k) => typeof k === 'string' && Object.hasOwn(TYPES, k))),
      ].slice(0, 3);
      if (types.length) {
        const saved = { types, text: cleanText(rec.text, 1500) };
        if (!t.confirmation) turn.recommendation = saved;
        else if (
          Object.hasOwn(purposeGroups, rec.activity) &&
          types.every((k) => purposeGroups[rec.activity].includes(k))
        )
          turn.confirmation = { ...saved, activity: rec.activity };
      }
    }
    turn.status = 'done';
  }
  return turn;
}
function saveThread() {
  try {
    const turns = app.thread.slice(-MAX_TURNS).map((t) => {
      const { photo, ...rest } = t;
      return photo ? { ...rest, hadPhoto: true } : rest;
    });
    localStorage.setItem(
      THREAD_KEY,
      JSON.stringify({ turns, draft: app.draft, queue: app.queue, design: app.design }),
    );
  } catch {}
}
try {
  const raw = JSON.parse(localStorage.getItem(THREAD_KEY) || 'null');
  if (raw && Array.isArray(raw.turns))
    app.thread = raw.turns.slice(-MAX_TURNS).map(sanitizeTurn).filter(Boolean);
  if (raw?.draft) app.draft = ops.sanitizeItem(raw.draft);
  if (app.draft && Array.isArray(raw?.queue))
    app.queue = raw.queue.slice(0, 23).map(ops.sanitizeItem);
  try {
    if (
      raw?.design &&
      Object.hasOwn(THEMES, raw.design.theme) &&
      typeof raw.design.surfaceId === 'string' &&
      typeof raw.design.base === 'string' &&
      raw.design.base.length < 300000
    ) {
      app.design = {
        surfaceId: raw.design.surfaceId.slice(0, 100),
        base: raw.design.base,
        theme: raw.design.theme,
        mode: raw.design.mode === 'theme' ? 'theme' : 'house',
        state: validateState(raw.design.state),
        applied: !!raw.design.applied,
        omitted: Array.isArray(raw.design.omitted)
          ? raw.design.omitted.slice(0, 120).map((x) => cleanText(x, 100))
          : [],
        skipped: Array.isArray(raw.design.skipped)
          ? raw.design.skipped.slice(0, 12).map((x) => cleanText(x, 40))
          : [],
      };
    }
  } catch {
    app.design = null;
  }
} catch {
  app.thread = [];
  app.queue = [];
}

// ---------- 기록 ----------
export function turnId() {
  return `t${Date.now().toString(36)}${(seq++).toString(36)}`;
}
let draftSession = 0;
function recordSnapshot(json, placement) {
  if (placement || app.history.at(-1)?.json !== json) app.history.push({ json, placement });
  if (app.history.length > 40) app.history.shift();
  app.future = [];
  return app.history.length;
}
export function snapshot(placement) {
  settleSceneGesture();
  settleWindowGesture();
  if (liveEdit) liveEdit.before = null;
  return recordSnapshot(JSON.stringify(app.state), placement);
}
let sceneBefore = null;
let windowGesture = null;
let liveEdit = null;
const movableState = ({ items, avatar, floorplan }) => ({ items, avatar, floorplan });
function savedLayout() {
  const state = sceneBefore ? { ...app.state, ...sceneBefore } : app.state;
  if (windowGesture?.roomId !== state.roomId) return state;
  return { ...state, room: { ...state.room, windows: windowGesture.windows } };
}
function settleSceneGesture(cancel = false) {
  const before = sceneBefore;
  if (!before) return false;
  sceneBefore = null;
  if (JSON.stringify(before) !== JSON.stringify(movableState(app.state))) {
    if (cancel) Object.assign(app.state, before);
    else recordSnapshot(JSON.stringify({ ...app.state, ...before }));
  }
  return true;
}
function finishSceneGesture(cancel = false) {
  if (!settleSceneGesture(cancel)) return false;
  persist();
  emit(cancel ? 'restore-move' : undefined);
  return true;
}
function restore(json) {
  if (liveEdit) liveEdit.before = null;
  const roomBefore = app.state.roomId;
  Object.assign(app.state, floorplanView(validateState(JSON.parse(json))));
  if (app.design) {
    if (designBase() === app.design.base) app.design.applied = false;
    else if (designBase() === designBase(app.design.state)) app.design.applied = true;
  }
  const changedRoom = roomBefore !== app.state.roomId;
  if (changedRoom || !app.state.items.some((a) => a.id === app.selected)) {
    app.selected = null;
    if (app.target.type === 'item') app.target = app.draft ? { type: 'draft' } : { type: 'room' };
  }
  if (changedRoom) {
    app.view.preview = null;
    app.view.door = null;
    app.view.avatarBar = false;
    spaceEvent();
  }
}
// 되돌리기 전후를 비교해 무엇이 바뀌었는지 한두 마디로 말한다. "방금 바꾼 내용"만으로는 무엇이 사라졌는지 알기 어렵다.
export function describeRestore(before, after) {
  const rooms = (st) => new Map(spaces(st).map((r) => [r.roomId, r])),
    was = rooms(before),
    now = rooms(after),
    names = (list) => {
      const out = list.slice(0, 2).join(', ');
      return list.length > 2 ? `${out} 외 ${list.length - 2}개` : out;
    },
    gone = [],
    back = [],
    changed = [],
    lines = [];
  for (const [id, r] of was) if (!now.has(id)) lines.push(`${josa(r.name, '이/가')} 없어졌어요.`);
  for (const [id, r] of now)
    if (!was.has(id)) lines.push(`${josa(r.name, '이/가')} 다시 생겼어요.`);
  for (const [id, r] of now) {
    const old = was.get(id);
    if (!old) continue;
    const a = old.room,
      b = r.room;
    if (old.name !== r.name) lines.push(`방 이름을 ‘${r.name}’으로 바꿨어요.`);
    if (a.type !== b.type)
      lines.push(`${r.name}의 종류를 ${josa(ROOM_TYPES[b.type].name, '으로/로')} 바꿨어요.`);
    if (a.w !== b.w || a.d !== b.d || a.h !== b.h)
      lines.push(`${r.name}의 치수를 ${b.w} × ${b.d} × ${b.h}m로 바꿨어요.`);
    if (a.wallColor !== b.wallColor || a.floorColor !== b.floorColor)
      lines.push(`${r.name}의 벽이나 바닥 색이 바뀌었어요.`);
    if (JSON.stringify(a.windows) !== JSON.stringify(b.windows))
      lines.push(`${r.name}의 창문 상태가 바뀌었어요.`);
    const from = before.floorplan.positions[id],
      to = after.floorplan.positions[id];
    if (from && to && (from.x !== to.x || from.z !== to.z))
      lines.push(`${r.name}의 위치가 바뀌었어요.`);
    // 저장 형식의 키 순서는 되살릴 때 달라질 수 있어 보이는 값만 비교한다.
    const look = (i) => JSON.stringify([i.type, i.name, i.dims, i.x, i.z, i.angle, i.color]),
      items = new Map(old.items.map((i) => [i.id, i]));
    for (const i of r.items) {
      const o = items.get(i.id);
      if (!o) back.push(nameOf(i));
      else if (look(o) !== look(i)) changed.push(nameOf(i));
      items.delete(i.id);
    }
    for (const o of items.values()) gone.push(nameOf(o));
  }
  if (gone.length) lines.push(`${josa(names(gone), '이/가')} 빠졌어요.`);
  if (back.length) lines.push(`${josa(names(back), '이/가')} 다시 놓였어요.`);
  if (changed.length) lines.push(`가구 ${names(changed)}의 상태가 바뀌었어요.`);
  if (JSON.stringify(before.floorplan.doors) !== JSON.stringify(after.floorplan.doors))
    lines.push('연결 문의 설정이 바뀌었어요.');
  if (Object.keys(after.avatar).some((key) => before.avatar[key] !== after.avatar[key]))
    lines.push('키 아바타의 상태가 바뀌었어요.');
  return lines.slice(0, 3).join(' ');
}
function draftList() {
  return { draft: app.draft, queue: [...app.queue] };
}
function beginPlacement() {
  const placement = { session: draftSession, before: draftList(), tools: [] };
  snapshot(placement);
  return placement;
}
function restorePlacement(placement, redo) {
  if (!placement || placement.session !== draftSession) return false;
  const [from, to] = redo
    ? [placement.before, placement.after]
    : [placement.after, placement.before];
  if (
    app.draft !== from.draft ||
    app.queue.length !== from.queue.length ||
    !app.queue.every((draft, i) => draft === from.queue[i])
  )
    return false;
  app.draft = to.draft;
  app.queue = [...to.queue];
  for (const { tool, draft, item } of placement.tools) {
    if (tool.target === (redo ? draft : item)) tool.target = redo ? item : draft;
  }
  app.view.preview = null;
  if (app.draft) {
    app.selected = null;
    app.target = { type: 'draft' };
  } else if (redo) {
    app.selected = placement.lastItemId;
    app.target = { type: 'item', id: app.selected };
  }
  return !redo;
}
function updatedDraft(previous, candidate) {
  const next = ops.sanitizeItem(candidate);
  if (previous?.id !== next.id) return next;
  if (JSON.stringify(previous) === JSON.stringify(next)) return previous;
  if (app.future.some(({ placement }) => placement?.before.draft === previous)) app.future = [];
  return next;
}

// opts.quiet: 대화에서 부른 되돌리기는 요청에 답하고, 도면 버튼은 알림으로 결과를 알린다.
function replayLayout(redo, opts) {
  if (finishSceneGesture(true) || finishWindowGesture(true)) return true;
  const [source, dest] = redo ? [app.future, app.history] : [app.history, app.future];
  if (!source.length) return false;
  const before = structuredClone(app.state);
  const { json, placement } = source.pop();
  dest.push({ json: JSON.stringify(app.state), placement });
  restore(json);
  const recovered = restorePlacement(placement, redo);
  const said =
    [
      describeRestore(before, app.state),
      recovered &&
        (app.queue.length ? '초안과 대기 중인 가구를 복원했어요.' : '초안을 복원했어요.'),
    ]
      .filter(Boolean)
      .join(' ') || '바뀐 내용이 없어요.';
  if (opts?.quiet !== true) {
    const message = `${redo ? '다시 적용했어요.' : '되돌렸어요.'} ${said}`;
    const walker = app.scenes.three?.walkMode;
    if (app.view.walk && walker && !walker.paused) walker.status(message);
    else toast(message);
  }
  persist();
  emit();
  return said;
}
export function undo(opts) {
  return replayLayout(false, opts);
}
export function redo(opts) {
  return replayLayout(true, opts);
}

// ---------- 대화 ----------
function push(turn) {
  const t = { id: turnId(), roomId: app.state.roomId, ...turn };
  if (t.role === 'assistant') {
    t.surfaces = (t.surfaces || []).map((s) => ({
      id: turnId(),
      ...s,
      target: bindToolRoom(s.target, app.state.roomId),
    }));
    t.receipt ||= [];
    t.suggestions ||= [];
    t.engine ||= 'rule';
    t.status ||= 'done';
  }
  app.thread.push(t);
  if (app.thread.length > MAX_TURNS) app.thread = app.thread.slice(-MAX_TURNS);
  return t;
}
function event(text) {
  return push({ role: 'event', text });
}
let roomEpoch = 0;
function spaceEvent() {
  roomEpoch++;
  const r = app.state.room;
  return event(`${app.state.name}: ${ROOM_TYPES[r.type].name} ${r.w} × ${r.d}m`);
}
export function clearThread() {
  draftSession++;
  if (pending) {
    app.modelSeq++;
    pending = null;
    interruptAI();
  }
  if (app.busy?.kind === 'model') app.busy = null;
  if (app.busy?.kind === 'vision') cancelModel();
  app.thread = [];
  app.design = null;
  app.draft = null;
  app.queue = [];
  app.photo = null;
  endPhotoRead();
  app.photoError = '';
  fileReadSeq++;
  app.fileLoading = false;
  app.fileError = '';
  app.target = app.selected ? { type: 'item', id: app.selected } : { type: 'room' };
  persist();
  emit();
}
export const roomTarget = () => ({ type: 'room', roomId: app.state.roomId });
export function subject(target = app.target) {
  if (target?.type === 'item') {
    if (target.roomId && target.roomId !== app.state.roomId) return null;
    return app.state.items.find((a) => a.id === target.id) || null;
  }
  if (target?.type === 'draft')
    return app.draft && (!target.id || target.id === app.draft.id) ? app.draft : null;
  return null;
}

// ---------- 선택과 초안 ----------
export function select(id) {
  if (app.selected === id && !(id === null && app.view.avatarBar)) return;
  app.selected = id;
  app.target = id ? { type: 'item', id } : app.draft ? { type: 'draft' } : { type: 'room' };
  app.view.preview = null;
  app.view.avatarBar = false;
  app.view.door = null;
  emit();
}
export function setTarget(target) {
  app.target = target;
  if (target.type !== 'item') app.selected = null;
  emit();
}
export function selectRoomItem(id) {
  if (app.view.three && !app.view.threeRoom) setThreeRoom(true);
  select(id);
}

export function nudgeItem(id, { dx, dz }, largeStep = false) {
  const item = app.state.items.find((a) => a.id === id);
  if (!item || sceneBefore || windowGesture) return;
  selectRoomItem(id);
  const step = largeStep ? 0.25 : 0.05;
  sceneCallbacks.start();
  sceneCallbacks.move(id, item.x + dx * step, item.z + dz * step, false);
  sceneCallbacks.commit();
}
export function setPreview(preview) {
  app.view.preview = preview;
  emit();
}
function nameOf(item) {
  return item?.name || '가구';
}

// ---------- 계획 적용 ----------
function placeDraftInto(turn) {
  const d = app.draft;
  if (!d) {
    turn.text = '놓을 초안이 없어요. 먼저 가구를 말하거나 골라 주세요.';
    turn.surfaces.push({ kind: 'catalog', target: roomTarget() });
    return;
  }
  const state = { ...app.state, items: [...app.state.items] };
  const { item, free } = ops.placeItem(state, d);
  const placement = beginPlacement();
  app.state.items = state.items;
  linkPlacedDraft(d, item, placement);
  turn.receipt.push({
    label: '배치',
    to: `${item.name} ${dimsText(item.dims)}cm`,
  });
  turn.text = free
    ? `${josa(item.name, '을/를')} 방에 놓았어요. 도면에서 끌어 옮기거나 회전할 수 있어요.`
    : `${josa(item.name, '을/를')} 놓았지만 빈자리가 없어 다른 가구와 겹쳐요. 크기를 줄이거나 위치를 옮겨 주세요.`;
  if (!free) turn.surfaces.push({ kind: 'impact', target: roomTarget() });
  turn.suggestions = [
    { label: '90° 돌리기', text: '90도 돌려줘', itemId: item.id },
    { label: '색 바꾸기', action: 'tool', arg: 'furniture-color', itemId: item.id },
    { label: '다른 가구', action: 'catalog' },
  ];
  // 기다리던 초안이 있으면 이어서 띄운다. 대상도 새 초안으로 옮긴다.
  const next = app.queue.shift();
  if (next) {
    app.draft = next;
    app.selected = null;
    app.target = { type: 'draft' };
    turn.text = free
      ? `${josa(item.name, '을/를')} 방에 놓았어요. 이어서 ${nameOf(next)} 초안을 띄웠어요.`
      : `${josa(item.name, '을/를')} 놓았지만 빈자리가 없어 다른 가구와 겹쳐요. 이어서 ${nameOf(next)} 초안을 띄웠어요.`;
    turn.receipt.push({ label: '새 초안', to: `${nameOf(next)} ${dimsText(next.dims)}cm` });
    turn.surfaces.push({ kind: 'furniture-size', target: { type: 'draft', id: next.id } });
    turn.suggestions = [
      { label: '방에 놓기', action: 'place', primary: true },
      ...(app.queue.length ? [{ label: '남은 가구 모두 놓기', action: 'place-all' }] : []),
      { label: '다른 가구', action: 'catalog' },
    ];
  }
  placement.after = draftList();
}
function placeItemWithUndo(place) {
  const next = { ...app.state, items: [...app.state.items] };
  const placed = place(next);
  snapshot();
  app.state.items = next.items;
  return placed;
}
// 놓인 가구를 초안의 기존 도구에서 계속 다룰 수 있게 한다.
function linkPlacedDraft(d, item, placement) {
  if (app.draft?.id === d.id) app.draft = null;
  const target = { type: 'item', id: item.id, roomId: app.state.roomId };
  for (const t of app.thread)
    for (const s of t.surfaces || [])
      if (s.target?.type === 'draft' && (!s.target.id || s.target.id === d.id)) {
        placement.tools.push({ tool: s, draft: s.target, item: target });
        s.target = target;
      }
  placement.lastItemId = item.id;
  app.selected = item.id;
  app.target = { type: 'item', id: item.id };
}
// 전체가 들어가는지 먼저 검사한다. 실패하면 배치와 실행 취소 기록을 보존한다.
function placeBatch(state, list) {
  if (state.items.length + list.length > ops.MAX_ITEMS)
    throw Error('한 방에 가구 100개까지 놓을 수 있어요. 가구를 빼거나 나눠 놓아 주세요.');
  const staged = { ...state, items: [...state.items] };
  const placed = list.map((d) => ops.placeItem(staged, d));
  const blocked = placed.filter(({ free }) => !free).length;
  if (blocked)
    throw Error(
      `${blocked}개가 들어갈 빈자리가 없어요. 크기를 줄이거나 들어가는 가구만 하나씩 놓아 주세요.`,
    );
  return placed;
}
// 지금 초안과 기다리는 초안을 한꺼번에 놓는다. 되돌리기 한 번으로 모두 물린다.
function placeAllInto(turn) {
  const list = [app.draft, ...app.queue].filter(Boolean);
  if (!list.length) return placeDraftInto(turn);
  const placed = placeBatch(app.state, list);
  const placement = beginPlacement();
  app.state.items.push(...placed.map(({ item }) => item));
  const names = [];
  for (const [i, { item }] of placed.entries()) {
    linkPlacedDraft(list[i], item, placement);
    names.push(item.name);
    turn.receipt.push({ label: '배치', to: `${item.name} ${dimsText(item.dims)}cm` });
  }
  app.draft = null;
  app.queue = [];
  placement.after = draftList();
  const all = names.map((n, i) => (i < names.length - 1 ? josa(n, '과/와') : n)).join(' ');
  turn.text = `${josa(all, '을/를')} 방에 놓았어요. 도면에서 끌어 옮기거나 회전할 수 있어요.`;
  turn.suggestions = [
    { label: '가구 목록', action: 'tool', arg: 'items' },
    { label: '다른 가구', action: 'catalog' },
  ];
}

function runAction(action, arg, turn) {
  const s = app.state;
  // 문장에 적은 가구(arg.id)가 있으면 그 가구, 아니면 고른 가구에 한다.
  const item = (arg?.id && s.items.find((a) => a.id === arg.id)) || subject();
  switch (action) {
    case 'discard-draft':
      discardDraftInto(turn);
      break;
    case 'undo': {
      const said = undo({ quiet: true });
      turn.text = !said
        ? '되돌릴 내용이 없어요.'
        : typeof said === 'string'
          ? `되돌렸어요. ${said}`
          : turn.text;
      break;
    }
    case 'redo': {
      const said = redo({ quiet: true });
      turn.text = !said
        ? '다시 적용할 내용이 없어요.'
        : typeof said === 'string'
          ? `다시 적용했어요. ${said}`
          : turn.text;
      break;
    }
    case 'furnish-room': {
      const next = structuredClone(s);
      ops.switchSpace(next, arg.roomId);
      const placed = placeBatch(
        next,
        arg.types.map((type) => makeItem(type)),
      );
      snapshot();
      if (arg.roomId !== s.roomId) {
        app.selected = null;
        app.target = app.draft ? { type: 'draft' } : { type: 'room' };
      }
      next.items.push(...placed.map(({ item }) => item));
      Object.assign(s, next);
      turn.roomId = s.roomId;
      for (const { item } of placed)
        turn.receipt.push({ label: '배치', to: TYPES[item.type].name });
      turn.text = `${s.name}에 ${josa(placed.map(({ item }) => TYPES[item.type].name).join(', '), '을/를')} 놓았어요.`;
      turn.surfaces.push({ kind: 'items', target: roomTarget() });
      break;
    }
    case 'focus-item': {
      const room = spaces(s).find((r) => r.roomId === arg.roomId);
      const item = room?.items.find((i) => i.id === arg.id);
      if (!item) throw Error('그 가구를 찾지 못했어요.');
      if (s.roomId !== room.roomId) switchSpace(room.roomId);
      app.selected = item.id;
      app.target = { type: 'item', id: item.id };
      turn.roomId = s.roomId;
      turn.text = `${room.name}에서 ${josa(nameOf(item), '을/를')} 골랐어요. 바꿀 치수를 말해 주세요.`;
      turn.surfaces.push({ kind: 'furniture-dims', target: { type: 'item', id: item.id } });
      break;
    }
    case 'switch':
      snapshot();
      ops.switchSpace(s, arg.id);
      app.selected = null;
      app.target = app.draft ? { type: 'draft' } : { type: 'room' };
      turn.text = `${josa(s.name, '으로/로')} 옮겼어요. ${ROOM_TYPES[s.room.type].name} ${s.room.w} × ${s.room.d}m, 가구 ${s.items.length}개가 있어요.`;
      turn.surfaces.push({ kind: 'room-size', target: roomTarget() });
      break;
    case 'relocate': {
      // 겹친 것이 공간일 수도, 가구일 수도 있다. 공간부터 떼어 놓고 가구를 정리한다.
      const next = structuredClone(s),
        sp = ops.separateSpaces(next),
        r = ops.relocateConflicts(next),
        lines = [],
        both = (names) =>
          [...new Set(names)].map((n, i, a) => (i < a.length - 1 ? josa(n, '과/와') : n)).join(' ');
      if (sp.moved.length || r.moved) {
        snapshot();
        Object.assign(s, next);
      }
      if (sp.overlapped.length)
        lines.push(
          sp.remaining
            ? `${josa(both(sp.overlapped), '이/가')} 겹쳐 있는데 옮길 자리를 찾지 못했어요. 집 전체 2D에서 끌어 떼어 주세요.`
            : `${josa(both(sp.overlapped), '이/가')} 겹쳐 있었어요. ${josa(both(sp.moved), '을/를')} 겹치지 않게 옆으로 옮겼어요.`,
        );
      if (r.moved)
        lines.push(
          `가구 ${r.moved}개를 빈자리로 옮겼어요.${r.remaining ? ` ${r.remaining}개는 방보다 크거나 자리가 없어 그대로 두었어요.` : ''}`,
        );
      else if (r.remaining)
        lines.push('옮길 빈자리가 없어요. 가구 크기를 줄이거나 방을 넓혀 주세요.');
      else if (!sp.overlapped.length)
        lines.push('겹치거나 벽을 넘는 가구, 문이나 창 앞을 가리는 가구가 없어요.');
      turn.text = lines.join(' ');
      if (sp.moved.length)
        turn.receipt.push({ label: '집 배치', to: `${sp.moved.length}개 공간 이동` });
      if (r.moved) turn.receipt.push({ label: '자리 정리', to: `${r.moved}개 이동` });
      turn.surfaces.push({ kind: 'impact', target: roomTarget() });
      break;
    }
    case 'rotate-space': {
      const r = rotateLayout(arg?.id || s.roomId);
      turn.text = `${josa(r.name, '을/를')} 오른쪽으로 90° 돌렸어요. 이제 가로 ${r.w}m, 세로 ${r.d}m이고 가구도 함께 돌렸어요.${r.moved.length ? ' 옆 공간은 겹치지 않게 옮겼어요.' : ''}`;
      turn.receipt.push({ label: '방 돌리기', from: `${r.d} × ${r.w}m`, to: `${r.w} × ${r.d}m` });
      turn.suggestions = [
        { label: '한 번 더 돌리기', text: `${r.name} 돌려줘` },
        { label: '되돌리기', text: '되돌려줘' },
      ];
      break;
    }
    case 'clear': {
      snapshot();
      const n = ops.clearItems(s);
      app.selected = null;
      app.target = app.draft ? { type: 'draft' } : { type: 'room' };
      turn.text = n
        ? `가구 ${n}개를 비웠어요. 되돌리기로 다시 꺼낼 수 있어요.`
        : '이미 빈 방이에요.';
      if (n) turn.receipt.push({ label: '가구 비우기', to: `${n}개` });
      turn.suggestions = [
        { label: '가구 고르기', action: 'catalog' },
        ...(s.otherRooms.length ? [{ label: '공간 정리', action: 'tool', arg: 'spaces' }] : []),
      ];
      break;
    }
    case 'example':
      snapshot();
      ops.loadExample(s);
      app.selected = null;
      turn.text = '예시 방을 불러왔어요. 침대, 책상, 의자, 책장이 놓여 있어요.';
      turn.surfaces.push({ kind: 'items', target: roomTarget() });
      break;
    case 'rotate':
      snapshot();
      turn.receipt.push(...ops.rotateItem(s, item.id, arg?.deg ?? 90));
      turn.text = `${josa(nameOf(item), '을/를')} 돌렸어요.`;
      break;
    case 'duplicate': {
      const { item: copy, free } = placeItemWithUndo((state) => ops.duplicateItem(state, item.id));
      app.selected = copy.id;
      app.target = { type: 'item', id: copy.id };
      turn.text = free
        ? `${josa(nameOf(item), '을/를')} 하나 더 놓았어요.`
        : `${josa(nameOf(item), '을/를')} 복제했지만 빈자리가 없어 겹쳐요.`;
      turn.receipt.push({ label: '복제', to: copy.name });
      break;
    }
    case 'delete':
      snapshot();
      ops.removeItem(s, item.id);
      // 고르지 않은 가구를 뺐으면 고른 가구는 그대로 둔다.
      if (app.selected === item.id || app.target?.id === item.id) {
        app.selected = null;
        app.target = app.draft ? { type: 'draft' } : { type: 'room' };
      }
      turn.text = `${josa(nameOf(item), '을/를')} 뺐어요. 되돌리기로 다시 놓을 수 있어요.`;
      turn.receipt.push({ label: '삭제', to: nameOf(item) });
      break;
    case 'place':
      placeDraftInto(turn);
      break;
    case 'place-all':
      placeAllInto(turn);
      break;
  }
}

function applyPlan(plan, turn) {
  if (plan.action) return runAction(plan.action, plan.arg, turn);
  const c = plan.changes || {};
  const s = app.state;
  const remote =
    !c.addSpace &&
    plan.destination &&
    plan.destination !== s.roomId &&
    (c.room ||
      c.item ||
      c.draft ||
      plan.ask === 'item' ||
      plan.recommendation ||
      plan.confirmation);
  const staged = remote || (!c.addSpace && c.room && c.item) ? structuredClone(s) : null;
  if (remote) ops.switchSpace(staged, plan.destination);
  let roomRows, itemRows;
  // 한 턴에 이뤄지는 방 이동과 편집을 먼저 검증한 뒤 실행 취소를 한 번 기록한다.
  if (staged) {
    if (c.room) roomRows = ops.setRoom(staged, c.room);
    if (c.item) itemRows = ops.updateItem(staged, c.item.id, c.item.next);
    if (c.draft) ops.sanitizeItem(c.draft);
    snapshot();
    if (
      !remote &&
      (c.room.wallColor !== s.room.wallColor || c.room.floorColor !== s.room.floorColor)
    )
      rememberFinish(s.room);
    Object.assign(s, staged);
  }
  if (remote) {
    app.selected = null;
    app.target = { type: 'room' };
    app.view.preview = null;
    turn.roomId = s.roomId;
    turn.receipt.push({ label: '대상 공간', to: s.name });
  }
  if (c.addSpace) {
    // "화장실 옆에"처럼 기준 공간을 말했으면 그 공간의 벽에, 아니면 지금 방의 벽에 붙인다.
    const near = c.near || null,
      anchor = near?.roomId || s.roomId,
      next = structuredClone(s);
    ops.addSpace(next, c.addSpace, near?.side || null, {
      room: c.room,
      anchor,
      strict: false,
      label: c.label || null,
    });
    snapshot();
    Object.assign(s, next);
    app.view.addSide = null;
    app.view.ghostRoom = null;
    app.selected = null;
    app.target = app.draft ? { type: 'draft' } : { type: 'room' };
    const at = ops.attachedTo(s, s.roomId, anchor),
      where = at ? `${at.name} ${ops.SIDES[at.side]}` : '';
    turn.receipt.push({ label: '새 공간', to: s.name });
    if (where) turn.receipt.push({ label: '자리', to: where });
    turn.receipt.push({ label: '크기', to: `${s.room.w} × ${s.room.d} × ${s.room.h}m` });
    // 모델이 쓴 답이 아니면, 실제로 붙은 자리를 넣어 앱이 답을 쓴다.
    if (plan.replyBy !== 'model') {
      const lines = [];
      if (near?.missing)
        lines.push(`${josa(near.missing, '이/가')} 아직 없어서 지금 방을 기준으로 잡았어요.`);
      else if (near?.side && at && at.side !== near.side)
        lines.push(`${ops.SIDES[near.side]}에는 자리가 없어 다른 벽에 붙였어요.`);
      lines.push(
        where
          ? `${where}에 ${josa(s.name, '을/를')} 붙였어요.`
          : `${josa(s.name, '을/를')} 새로 만들었어요.`,
        `가로 ${s.room.w}m, 세로 ${s.room.d}m예요.`,
      );
      if (plan.intent === 'compound') lines.push(turn.text);
      turn.text = lines.join(' ');
    }
  } else if (c.room) {
    if (!staged) {
      const next = structuredClone(s);
      roomRows = ops.setRoom(next, c.room);
      snapshot();
      if (c.room.wallColor !== s.room.wallColor || c.room.floorColor !== s.room.floorColor)
        rememberFinish(s.room);
      Object.assign(s, next);
    }
    turn.receipt.push(...roomRows);
  }
  if (c.item) {
    if (!staged) snapshot();
    turn.receipt.push(...(itemRows || ops.updateItem(s, c.item.id, c.item.next)));
    // 이름으로 고친 가구를 다음 말의 대상으로 이어 준다. 답을 기다리며 새로 고른 대상은 유지한다.
    const sameTarget = (a, b) => a?.type === b?.type && a?.id === b?.id && a?.roomId === b?.roomId;
    if (staged || !plan.sourceTarget || sameTarget(app.target, plan.sourceTarget)) {
      app.selected = c.item.id;
      app.target = { type: 'item', id: c.item.id };
    }
  }
  if (c.draft) {
    const before = app.draft;
    app.draft = updatedDraft(before, c.draft);
    app.target = { type: 'draft' };
    app.selected = null;
    if (plan.mode === 'new' || !before)
      turn.receipt.push({
        label: '새 초안',
        to: `${TYPES[app.draft.type].name} ${dimsText(app.draft.dims)}cm`,
      });
    else turn.receipt.push(...ops.diffItem(before, app.draft).map((r) => ({ ...r, tag: '초안' })));
    // 새 초안을 잡으면 예전에 기다리던 초안은 버리고, 이번에 함께 말한 가구만 차례로 둔다.
    if (plan.mode === 'new' || c.queue)
      app.queue = (c.queue || []).slice(0, 23).map(ops.sanitizeItem);
    for (const q of c.queue ? app.queue : [])
      turn.receipt.push({
        label: '다음 초안',
        to: `${TYPES[q.type].name} ${dimsText(q.dims)}cm`,
      });
  }
}

function historyForModel() {
  return app.thread
    .filter((t) => t.role !== 'event' && t.text)
    .slice(-4)
    .map((t) => ({
      role: t.role === 'user' ? 'user' : 'assistant',
      content: t.text.slice(0, 300),
    }));
}
// said는 이번 문장 앞의 사용자 말이다. "왜 화장실로 만들어?" 같은 말이 가리키는 앞 요청을 찾을 때 쓴다.
function context() {
  const said = app.thread
    .filter((t) => t.role === 'user' && !t.action && t.text)
    .slice(-5, -1)
    .map((t) => t.text);
  return { state: app.state, target: app.target, draft: app.draft, queue: app.queue, said };
}
function modelContext(ctx) {
  const { state, target: selected, draft } = ctx;
  const s = selected.type === 'item' ? state.items.find((i) => i.id === selected.id) : draft;
  const r = state.room;
  const target =
    selected.type === 'item' && s
      ? `선택한 가구 ${s.name}(${s.type})`
      : selected.type === 'draft' && s
        ? `방에 놓기 전 초안 ${s.name}(${s.type})`
        : '방';
  return {
    target: s && selected.type !== 'room' ? `${target} ${dimsText(s.dims)}cm` : target,
    furniture: [...new Set(state.items.map((i) => TYPES[i.type].name))].slice(0, 12),
    room: `${state.name} · ${ROOM_TYPES[r.type].name} 가로 ${r.w}m 세로 ${r.d}m 천장 ${r.h}m · 놓인 가구 ${state.items.length}개${draft ? ` · 초안 ${draft.name}` : ''}`,
    photo:
      app.photo?.analyzed &&
      app.photo.roomId === state.roomId &&
      selected.type === 'draft' &&
      app.photo.draftId === draft?.id
        ? `사진 분류 후보: ${(app.photo.candidates || []).map((c) => TYPES[c.type].name).join(', ')}. 현재 고른 초안: ${draft?.name || '없음'}. 사진 자체나 실제 치수는 제공되지 않음.`
        : undefined,
    spaces: spaces(state)
      .filter((x) => x.roomId !== state.roomId)
      .map((x) => x.name),
  };
}
const engineName = () => (String(app.ai.model || '').startsWith('gemma') ? 'gemma' : 'qwen');
function fallbackReason() {
  if (['loading', 'unsupported', 'error'].includes(app.ai.text)) return app.ai.text;
  return 'off';
}
const withPhoto = (plan, extra) =>
  extra.length ? { ...plan, surfaces: [...extra, ...(plan.surfaces || [])] } : plan;

const measurements = new WeakMap();
function finishTurn(turn, plan, meta) {
  Object.assign(turn, {
    text: [turn.photoIntro, plan.reply].filter(Boolean).join(' '),
    surfaces: (plan.surfaces || []).map((s) => ({ id: turnId(), ...s })),
    suggestions: plan.suggestions || [],
    status: 'done',
    ...meta,
  });
  if (plan.spaceRequest) turn.spaceRequest = plan.spaceRequest;
  if (plan.spaceAnchor) turn.spaceAnchor = plan.spaceAnchor;
  if (plan.spaceAnchors) turn.spaceAnchors = plan.spaceAnchors;
  if (plan.spaceSide) turn.spaceSide = plan.spaceSide;
  if (plan.spaceDims) turn.spaceDims = plan.spaceDims;
  if (plan.spaceChoice) turn.spaceChoice = plan.spaceChoice;
  if (plan.recommendation) turn.recommendation = plan.recommendation;
  if (plan.confirmation) turn.confirmation = plan.confirmation;
  if (plan.note) turn.note = plan.note;
  try {
    if (!plan.error) {
      applyPlan(plan, turn);
      const m = plan.measureText && appliedSize(plan.measureText, plan, app);
      if (m) measurements.set(turn, m);
    } else turn.tone = 'error';
  } catch (e) {
    turn.text = e.message;
    turn.tone = 'error';
    if (plan.action === 'place-all') retryPlacement(turn);
    if (plan.changes?.addSpace) {
      turn.surfaces = [];
      turn.suggestions = [];
    }
  }
  fixRoomTargets(turn);
  persist();
  emit();
}

// 상담 모델이 준비돼 있으면 모델이 문장을 먼저 해석한다(interpret.js가 검증).
// 모델이 준비 중·꺼짐·미지원이거나 답이 늦거나 틀리면 규칙(planner.js)으로 처리하고 그 이유를 턴에 남긴다.
const MODEL_TIMEOUT = 25000;
let pending = null;
export async function send(raw) {
  const text = String(raw || '')
    .trim()
    .slice(0, 1500);
  const pendingPhoto = app.photo && !app.photo.sent ? app.photo : null;
  if ((!text && !pendingPhoto) || app.busy || app.photoLoading || app.fileLoading) return;
  revealConversation();
  const last = app.thread.at(-1);
  if (!pendingPhoto && last?.confirmation && /^(?:네|응|그래|맞아(?:요)?)[.!]?$/.test(text))
    return confirmFurnitureUse(last);
  const recSurface = last?.surfaces?.find((s) => s.kind === 'recommendations');
  if (recSurface && !pendingPhoto) {
    const rec = recommendationFor(recSurface.id);
    const ordinal = text.match(
      /^(첫|두|세|[123])\s*(?:번째|번|째)(?:로|로 할게|로 해줘|요)?[.!]?$/,
    );
    const index = ordinal && { 첫: 0, 두: 1, 세: 2, 1: 0, 2: 1, 3: 2 }[ordinal[1]];
    const choice =
      rec?.active && (ordinal ? rec.types[index] : rec.types.find((k) => text === TYPES[k].name));
    if (choice) return chooseRecommendation(recSurface.id, choice);
    if (rec?.active && ordinal) {
      push({ role: 'user', text });
      finishTurn(
        push({ role: 'assistant', text: '' }),
        {
          reply: `후보가 ${rec.types.length}개예요. 아래에서 하나 골라 주세요.`,
          recommendation: { types: rec.types, text: rec.text },
          surfaces: [{ kind: 'recommendations', target: { type: 'room' } }],
        },
        { engine: 'app' },
      );
      return;
    }
  }
  const history = historyForModel();
  push({ role: 'user', text, ...(pendingPhoto ? { photo: pendingPhoto.data } : {}) });
  const turn = push({ role: 'assistant', text: '' });
  let extra = [];
  if (pendingPhoto) {
    pendingPhoto.sent = true;
    pendingPhoto.surfaceId = turnId();
    extra = [{ id: pendingPhoto.surfaceId, kind: 'photo', target: { type: 'room' } }];
  }
  if (pendingPhoto) {
    pendingPhoto.caption = text;
    pendingPhoto.captionPending = !!text;
    pendingPhoto.roomId = app.state.roomId;
    pendingPhoto.history = history;
    const auto =
      app.ai.vision === 'ready' ||
      (!['user', 'url', 'later', 'ask'].includes(app.ai.why) && !handheld());
    finishTurn(
      turn,
      {
        reply: auto
          ? `사진을 받았어요. 가구 종류를 확인할게요.${text ? ' 함께 보낸 설명도 반영해요.' : ''}`
          : `사진을 받았어요. 아래에서 사진 판별을 시작하거나 종류를 직접 골라 주세요.${text ? ' 고른 종류에 설명도 반영해요.' : ''}`,
        surfaces: extra,
      },
      { engine: 'app' },
    );
    if (auto) await analyzePhoto();
    return;
  }
  if (last?.spaceRequest && last.roomId === app.state.roomId) {
    const answer = spaceFollowup(text);
    if (last.spaceAnchors?.length) {
      const selected = spaceAnchorAnswer(text, last.spaceAnchors);
      if (selected) {
        if (last.spaceChoice)
          return respondToSpaceFollowup(
            {},
            { ...last, spaceAnchor: selected, spaceAnchors: undefined },
            turn,
            history,
            extra,
          );
        return respondToText(last.spaceRequest, turn, history, extra, {
          anchor: selected,
          side: last.spaceSide,
          dims: last.spaceDims,
        });
      }
      if (answer) return respondToSpaceFollowup(answer, last, turn, history, extra);
      if (selected === null || /^\d+\s*번/.test(text)) {
        finishTurn(
          turn,
          {
            reply: '그 번호의 방이 없어요. 아래에서 기준으로 삼을 방을 골라 주세요.',
            suggestions: last.suggestions,
            spaceRequest: last.spaceRequest,
            spaceAnchors: last.spaceAnchors,
            spaceSide: last.spaceSide,
            spaceDims: last.spaceDims,
            spaceChoice: last.spaceChoice,
          },
          { engine: 'app' },
        );
        return;
      }
    }
    if (answer) return respondToSpaceFollowup(answer, last, turn, history, extra);
  }
  return respondToText(text, turn, history, extra);
}

function spaceAnchorAnswer(text, ids) {
  const answer = text.trim().replace(/\s*옆(?:에)?[.!?]?$/u, '');
  const order = answer.match(
    /^(첫|두|둘|세|셋|\d+)\s*(?:번째|번|째)(?:\s*방)?(?:으?로)?(?:\s*해\s*(?:줘요?|주세요)|요)?[.!?]?$/u,
  );
  const rooms = spaces(app.state);
  if (order) {
    const index = { 첫: 1, 두: 2, 둘: 2, 세: 3, 셋: 3 }[order[1]] || Number(order[1]);
    return rooms.find((room) => room.roomId === ids[index - 1])?.roomId ?? null;
  }
  const matches = rooms.filter((room) => ids.includes(room.roomId) && room.name === answer);
  return matches.length === 1 ? matches[0].roomId : undefined;
}

function respondToSpaceFollowup(answer, last, turn, history, extra) {
  const { sizeText, side } = answer;
  const choice = answer.choice || spaceTypeAnswer(last.spaceChoice || '');
  const plan = {
    spaceRequest: last.spaceRequest,
    spaceAnchor: last.spaceAnchor,
    spaceAnchors: last.spaceAnchors,
    spaceSide: side || last.spaceSide,
    spaceDims: last.spaceDims,
    spaceChoice: last.spaceChoice,
    suggestions: last.suggestions,
  };
  const direction = side ? `붙일 위치를 ${ops.SIDES[side]}으로 바꿨어요. ` : '';
  const prompt = last.spaceAnchors?.length
    ? '기준으로 삼을 방을 골라 주세요.'
    : '어떤 공간을 추가할까요?';
  plan.reply = direction + prompt;
  if (sizeText) {
    try {
      const dims = parseRoomDimensions(sizeText);
      const labels = { w: '가로', d: '세로', h: '천장 높이' };
      const said = Object.entries(dims)
        .map(([key, value]) => `${labels[key]} ${value}m`)
        .join(', ');
      plan.spaceDims = { ...last.spaceDims, ...dims };
      plan.reply = `${direction}${said}로 적어 뒀어요. ${prompt}`;
    } catch (e) {
      if (choice && !choice.unsupported) {
        plan.spaceChoice = choice.name;
        if (!last.spaceAnchors?.length) plan.suggestions = [];
        plan.reply = `${josa(choice.name, '으로/로')} 기억해 둘게요. ${e.message}`;
      } else {
        plan.reply = `${e.message} ${prompt}`;
      }
      finishTurn(turn, plan, { engine: 'app' });
      return;
    }
  }
  if (last.spaceAnchors?.length) {
    if (answer.choice) plan.spaceChoice = choice.name;
    if (answer.choice?.unsupported) {
      plan.reply = `${unsupportedSpacePlan(choice.name).reply} ${prompt}`;
    } else if (answer.choice) {
      plan.reply = `${josa(choice.name, '으로/로')} 기억해 둘게요. ${plan.reply}`;
    }
    finishTurn(turn, plan, { engine: 'app' });
    return;
  }
  if (choice?.unsupported) {
    finishTurn(
      turn,
      {
        ...unsupportedSpacePlan(choice.name, last.spaceRequest),
        spaceDims: plan.spaceDims,
        spaceAnchor: last.spaceAnchor,
        spaceSide: plan.spaceSide,
      },
      { engine: 'app' },
    );
    return;
  }
  if (choice)
    return respondToText(`${last.spaceRequest}. 거기는 ${choice.name}임`, turn, history, extra, {
      dims: plan.spaceDims,
      anchor: last.spaceAnchor,
      side: plan.spaceSide,
    });
  finishTurn(turn, plan, { engine: 'app' });
}

async function respondToText(text, turn, history, extra = [], spaceContext = {}) {
  const keep = keepAction(text);
  if (
    app.design &&
    /^(?:이대로\s*)?(?:초안\s*|집\s*전체\s*)?(?:적용|반영)(?:해\s*줘|해줘|해|하자|할게|해요)?[.!]?$/u.test(
      text.trim(),
    )
  ) {
    const error = applyDesign();
    finishTurn(
      turn,
      {
        reply: error || '초안을 적용했어요. 평면도에서 방을 선택하거나 가구를 끌어 다듬어 보세요.',
        surfaces: [{ kind: 'floorplan', target: { type: 'room' } }],
      },
      { engine: 'app' },
    );
    return;
  }
  if (
    !keep &&
    /창문|창호/.test(text) &&
    !/(?:창문|창호)\s*(?:바로\s*)?(?:옆|앞|아래|밑|맞은편|근처)/.test(text)
  ) {
    finishTurn(
      turn,
      {
        reply: '창문은 아래 도구에서 벽과 치수, 위치를 정해 주세요.',
        surfaces: [{ kind: 'windows', target: roomTarget() }],
      },
      { engine: 'app' },
    );
    return;
  }
  const design = !keep && designRequest(text);
  if (design) return respondToDesign(design, turn);
  const comparison = !keep && parseComparisonCommand(text, { avatarOn: !!avatarLayout(app.state) });
  if (comparison) {
    let reply;
    try {
      if (comparison.kind === 'floorplan') {
        reply = '집 전체 평면도에서 방과 가구를 끌어 옮길 수 있어요.';
      } else if (comparison.kind === 'door') {
        // 문 명령의 답에는 집 전체 도구(문 목록)를 붙인다.
        comparison.kind = 'floorplan';
        reply = doorCommand(comparison);
      } else {
        const { patch, furniture } = comparison;
        const prefer = furniture
          ? app.state.items.find((i) => i.type === furniture)?.id
          : app.selected;
        // 가구를 말했는데 자세를 말하지 않았으면 그 가구에 맞는 자세로 읽는다.
        if (furniture && !patch.pose && patch.enabled)
          patch.pose = furniture === 'bed' ? 'lying' : 'sitting';
        const id =
          patch.pose && patch.pose !== 'standing' ? poseTarget(patch.pose, prefer)?.id : null;
        const error = updateAvatar(patch, id);
        if (error) throw Error(error);
        reply = avatarSentence();
        app.view.avatarBar = app.state.avatar.enabled;
      }
    } catch (e) {
      reply = e.message;
    }
    finishTurn(
      turn,
      { reply, surfaces: [{ kind: comparison.kind, target: { type: 'room' } }] },
      { engine: 'app' },
    );
    return;
  }
  const original = text;
  text = requestedText(text, app.state);
  const named = namedEdit(text, app.state);
  if (named?.focusType) {
    const hits = named.room.items.filter((i) => i.type === named.focusType);
    const plan =
      hits.length === 1
        ? { action: 'focus-item', arg: { roomId: named.room.roomId, id: hits[0].id }, surfaces: [] }
        : {
            reply: hits.length
              ? `${named.room.name}에 ${josa(TYPES[named.focusType].name, '이/가')} ${hits.length}개 있어요. 그 방의 도면에서 하나를 골라 주세요.`
              : `${named.room.name}에 ${josa(TYPES[named.focusType].name, '이/가')} 없어요.`,
            surfaces: [],
          };
    finishTurn(turn, plan, { engine: 'app' });
    return;
  }
  const ctx = context();
  if (turn.photoId) ctx.photoCaption = true;
  if (spaceContext.dims) ctx.spaceDims = spaceContext.dims;
  if (spaceContext.anchor) ctx.spaceAnchor = spaceContext.anchor;
  if (spaceContext.side) ctx.spaceSide = spaceContext.side;
  if (named?.room) {
    text = named.text;
    if (named.room.roomId !== app.state.roomId) {
      ctx.state = structuredClone(app.state);
      ops.switchSpace(ctx.state, named.room.roomId);
      Object.assign(ctx, { target: { type: 'room' }, draft: null, queue: [] });
    } else if (ctx.target.type === 'draft') {
      Object.assign(ctx, { target: { type: 'room' }, draft: null, queue: [] });
    }
  }
  const previous = app.thread.findLast(
    (t) => t !== turn && t.role === 'assistant' && t.status === 'done',
  );
  const followup = followupSize(text, ctx, named?.room ? null : measurements.get(previous));
  text = followup.text;
  ctx.guard = keep || named?.guard || followup.guard;
  const wrap = (plan) =>
    withPhoto(
      {
        ...plan,
        sourceTarget: app.target,
        destination: named?.room?.roomId,
        measureText: text,
      },
      extra,
    );
  if (app.ai.text !== 'ready') {
    finishTurn(turn, wrap(planTurn(text, ctx)), { engine: 'rule', fallback: fallbackReason() });
    return;
  }
  const version = ++app.modelSeq;
  const turnContext = structuredClone(ctx);
  const submittedTarget = structuredClone(app.target);
  const base = consultationBase(),
    epoch = roomEpoch;
  const stale = () => epoch !== roomEpoch || base !== consultationBase();
  turn.status = 'thinking';
  turn.engine = engineName();
  app.busy = {
    kind: 'model',
    turnId: turn.id,
    photoDraftId: turn.photoId ? app.draft?.id : undefined,
  };
  pending = { version, turn };
  saveThread();
  emit();
  let plan, meta, timer;
  try {
    const raw = await Promise.race([
      runAI('interpret', { text, history, context: modelContext(turnContext) }),
      new Promise(
        (_, reject) =>
          (timer = setTimeout(
            () => reject(Object.assign(Error('모델 답이 늦어요.'), { timeout: true })),
            MODEL_TIMEOUT,
          )),
      ),
    ]);
    if (version !== app.modelSeq) return;
    if (stale())
      throw Object.assign(Error('상담 중에 배치가 바뀌었어요. 지금 상태에서 다시 말해 주세요.'), {
        stale: true,
      });
    plan = planFromModel(raw, text, turnContext);
    if (plan.fallback) {
      meta = { engine: 'rule', fallback: plan.fallback };
      plan = planTurn(text, turnContext);
    } else {
      const fixes = plan.fixes || [];
      if (text !== original) fixes.unshift('문장에서 지정한 대상과 직전 치수를 반영');
      meta = { engine: engineName(), fixes };
    }
  } catch (e) {
    if (version !== app.modelSeq) return;
    if (e.timeout) interruptAI();
    if (e.stale || stale()) {
      plan = {
        reply: '상담 중에 배치가 바뀌었어요. 지금 상태에서 다시 말해 주세요.',
        surfaces: [],
      };
      meta = { engine: 'app' };
    } else {
      meta = {
        engine: 'rule',
        fallback: e.timeout ? 'timeout' : 'invalid',
        note: e.timeout ? undefined : `모델 답을 쓰지 못했어요: ${e.message}`,
      };
      plan = planTurn(text, turnContext);
    }
  } finally {
    clearTimeout(timer);
  }
  pending = null;
  app.busy = null;
  finishTurn(turn, { ...wrap(plan), sourceTarget: submittedTarget }, meta);
}

// 보기 옵션이나 선택 표시가 달라져도 요청 당시의 가구를 다룬다. 방 전환과 배치 편집은 만료시킨다.
const consultationBase = () => {
  const { roomId, name, room, items, otherRooms, floorplan, avatar } = app.state;
  return JSON.stringify([
    roomId,
    name,
    room,
    items,
    otherRooms,
    floorplan,
    avatar,
    app.draft,
    app.queue,
  ]);
};

// 보기 전환은 초안을 만료시키지 않는다. 방·가구·문을 실제로 편집했을 때만 다시 상담한다.
const canonical = (v) =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, x]) => [k, canonical(x)]),
        )
      : v;
const designBase = (state = app.state) =>
  JSON.stringify(
    canonical({
      rooms: spaces(state)
        .slice()
        .sort((a, b) => a.roomId.localeCompare(b.roomId)),
      floorplan: state.floorplan,
      avatar: state.avatar,
    }),
  );
export function designStale() {
  return !!app.design && app.design.base !== designBase();
}
// 시작 구조(평수 템플릿·방 개수·평면도 사진)로 집 전체를 바꾼다. 실행 취소 한 번으로 이전 배치를 되돌린다.
export function applyStartPlan(spec, { source, furniture = [], message }) {
  let built;
  try {
    built = ops.buildStartPlan(spec, { source, furniture });
  } catch (e) {
    return { error: e.message };
  }
  const missed = built.unplaced.length
    ? ` 자리가 없어 놓지 않은 가구: ${built.unplaced.join(', ')}.`
    : '';
  applyEditorLayout(built.state, `${message}${missed} 실행 취소로 이전 배치를 되돌려요.`);
  app.view.start = false;
  emit();
  return { unplaced: built.unplaced };
}
export function openStart() {
  app.view.menu = null;
  app.view.walk = null;
  app.view.start = true;
  emit();
}
export function closeStart() {
  app.view.start = false;
  emit();
}
// 가구 묶음(세트)을 맞는 방의 빈자리에 한 번에 놓는다. 실행 취소 한 번으로 모두 뺀다.
export function addFurnitureSet(id) {
  const set = FURNITURE_SETS.find((s) => s.id === id);
  if (!set) return null;
  cancelModel();
  const next = structuredClone(app.state);
  const result = ops.placeFurnitureSet(next, setPicks(id));
  push({ role: 'user', text: `${set.name} 넣기`, action: true });
  const missed = result.unplaced.length
    ? ` 자리가 없어 뺀 가구: ${result.unplaced.join(', ')}. 크기는 줄이지 않았어요.`
    : '';
  if (!result.placed.length) {
    push({
      role: 'assistant',
      text: `${josa(set.name, '을/를')} 놓을 빈자리가 없어요.${missed}`,
      tone: 'error',
    });
    commit();
    return result;
  }
  snapshot();
  Object.assign(app.state, next);
  app.selected = null;
  app.draft = null;
  app.queue = [];
  if (app.target.type !== 'room') app.target = { type: 'room' };
  const where = [...new Set(result.placed.map((p) => p.room))].join('·');
  push({
    role: 'assistant',
    text: `${set.name} ${result.placed.length}개를 ${where}에 놓았어요.${missed} 실행 취소 한 번으로 모두 뺄 수 있어요.`,
    suggestions: [{ label: '되돌리기', action: 'undo' }],
  });
  commit();
  return result;
}
// 인트로. 로고로 다시 열면 지금 배치를 이어 꾸밀 수 있게 returning으로 연다.
export function openIntro() {
  app.view.menu = null;
  app.view.walk = null;
  app.view.start = false;
  app.view.intro = { returning: true };
  emit();
}
// start가 참이면 인트로를 닫고 시작 창을 연다. 아니면 작업실로 바로 간다.
export function closeIntro({ start = false } = {}) {
  app.view.intro = null;
  app.view.start = start;
  emit();
}
// 구조를 바꿔도 같은 사람이 걸어 본다. 이전 집에서 앉은 자리나 자세는 가져오지 않는다.
function applyEditorLayout(next, message, { three = app.view.three } = {}) {
  cancelModel();
  cancelImport();
  finishSceneGesture(true);
  finishWindowGesture(true);
  snapshot();
  const { height, source, shoulderCm, depthCm } = app.state.avatar;
  Object.assign(next.avatar, { height, source, shoulderCm, depthCm });
  Object.assign(app.state, floorplanView(next));
  app.selected = null;
  app.draft = null;
  app.queue = [];
  app.design = null;
  app.target = { type: 'room' };
  app.photo = null;
  endPhotoRead();
  app.photoError = '';
  Object.assign(app.view, {
    preview: null,
    door: null,
    doorList: false,
    roomEditor: false,
    addSide: null,
    ghostRoom: null,
    avatarBar: false,
    menu: null,
    threeRoom: false,
    three,
  });
  event(message);
  persist();
  emit();
  return null;
}

export function inspectLayout(open = true) {
  app.view.inspecting = open;
  emit();
}
export function shareLayout(open = true) {
  app.view.sharing = open;
  emit();
}
export function applySharedLayout(next) {
  app.view.intro = null;
  app.view.sharing = false;
  applyEditorLayout(
    validateState(next),
    '공유받은 배치를 열었어요. 실행 취소로 이전 배치를 되돌려요.',
    { three: false },
  );
  toast('공유받은 배치를 열었어요.');
}

// 비교용 A는 명시적으로 보관한 집 한 채다. 배치 파일·대화·신체 치수와 별도로 관리한다.
let comparison;
export function readComparison() {
  if (!comparison) {
    try {
      const json = localStorage.getItem(COMPARE_KEY);
      comparison = { state: json ? loadState(JSON.parse(json)) : null };
    } catch {
      comparison = { state: null, note: '이 기기에서 이전 A를 읽지 못했어요.' };
    }
  }
  return comparison;
}
export function saveComparison(clear = false) {
  const { avatar, ...layout } = savedLayout();
  const state = clear ? null : validateState(layout);
  try {
    if (clear) localStorage.removeItem(COMPARE_KEY);
    else localStorage.setItem(COMPARE_KEY, JSON.stringify(layout));
    comparison = { state };
  } catch {
    comparison = {
      state,
      note: clear
        ? '기기에 남은 A를 지우지 못했어요.'
        : '저장 공간을 쓸 수 없어 이 탭에서만 A를 보관해요.',
    };
  }
  return comparison;
}
export function restoreComparison() {
  const saved = readComparison().state;
  if (!saved) return;
  app.view.inspecting = false;
  applyEditorLayout(validateState(saved), 'A 배치를 불러왔어요. 실행 취소로 B로 돌아가요.');
  toast('A 배치를 불러왔어요.');
}
export function applyDesign() {
  const d = app.design;
  if (!d || d.applied) return '적용할 새 초안이 없어요. 원하는 구성을 다시 말해 주세요.';
  if (designStale()) return '초안 뒤에 배치가 바뀌었어요. 지금 배치를 기준으로 다시 요청해 주세요.';
  // 검증을 끝낸 뒤 스냅샷 한 번으로 전체 변경을 기록한다.
  const next = floorplanView(validateState(d.state));
  snapshot();
  Object.assign(app.state, next);
  app.selected = null;
  app.draft = null;
  app.queue = [];
  app.target = { type: 'room' };
  d.applied = true;
  push({
    role: 'event',
    text: `${THEMES[d.theme].name} ${d.mode === 'house' ? '집 전체' : '마감'} 초안을 적용했어요. 실행 취소로 되돌릴 수 있어요.`,
  });
  persist();
  emit();
  return null;
}
async function respondToDesign(request, turn) {
  const version = ++app.modelSeq,
    base = designBase();
  const model = app.ai.text === 'ready';
  let timer;
  turn.status = 'thinking';
  turn.engine = model ? engineName() : 'rule';
  app.busy = { kind: 'model', turnId: turn.id };
  pending = { version, turn, text: request.text, extra: [], design: request };
  if (model) saveThread();
  emit();
  try {
    // 면적은 원문에서 읽은 값만 쓰고 모델이 새로 정하지 않는다.
    if (
      request.mode === 'house' &&
      (!Number.isFinite(request.areaM2) || request.areaM2 < 40 || request.areaM2 > 660)
    )
      throw Error('집 전체 면적을 40~660m²(약 12~200평)로 알려 주세요.');
    const generate = async () => {
      let correction;
      for (let attempt = 0; attempt < 2; attempt++) {
        const raw = await runAI('design', { request, correction });
        if (version !== app.modelSeq) throw Error('초안 만들기를 멈췄어요.');
        try {
          return readDesign(raw, request);
        } catch (e) {
          if (attempt) throw e;
          correction = e.correction || e.message;
          turn.note = '빠진 공간과 가구를 확인해 초안을 보완하는 중이에요.';
          emit();
        }
      }
    };
    const spec = model
      ? await Promise.race([
          generate(),
          new Promise((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  Object.assign(Error('집 전체 초안이 오래 걸려요. 다시 요청해 주세요.'), {
                    timeout: true,
                  }),
                ),
              90000,
            );
          }),
        ])
      : templateDesign(request);
    if (version !== app.modelSeq) return;
    if (base !== designBase())
      throw Error('상담 중에 배치가 바뀌었어요. 지금 배치를 기준으로 다시 요청해 주세요.');
    const built = ops.buildDesign(app.state, spec),
      surfaceId = turnId();
    app.design = { ...built, mode: spec.mode, theme: spec.theme, base, surfaceId, applied: false };
    finishTurn(
      turn,
      {
        reply:
          spec.mode === 'house'
            ? `${THEMES[spec.theme].name} 테마로 집 전체 초안을 준비했어요. 공간과 가구를 아래에서 확인한 뒤 적용해 주세요. 적용하면 현재 배치를 바꾸며, 한 번에 되돌릴 수 있어요.`
            : `${THEMES[spec.theme].name} 테마로 모든 공간의 벽과 바닥, 가구 색을 맞춘 초안이에요. 크기와 위치는 유지해요.`,
        surfaces: [{ id: surfaceId, kind: 'design', target: { type: 'room' } }],
        note: !model ? '상담 모델을 쓰지 않은 기본 구성 초안이에요.' : undefined,
      },
      model ? { engine: engineName() } : { engine: 'rule', fallback: fallbackReason() },
    );
  } catch (e) {
    if (version !== app.modelSeq) return;
    if (e.timeout) interruptAI();
    finishTurn(
      turn,
      {
        reply: /[가-힣]/.test(e.message)
          ? e.message
          : '상담 모델이 초안을 완성하지 못했어요. 다시 요청하거나 다른 모델을 골라 주세요.',
        surfaces: [],
        error: true,
      },
      { engine: model ? engineName() : 'rule', note: '집 전체 초안을 적용하지 않았어요.' },
    );
  } finally {
    clearTimeout(timer);
    if (version === app.modelSeq) {
      pending = null;
      app.busy = null;
      emit();
    }
  }
}

function bindToolRoom(target, roomId) {
  if (target?.type !== 'room' && target?.type !== 'item') return target;
  return target.roomId ? target : { ...target, roomId };
}
function fixRoomTargets(turn) {
  for (const s of turn.surfaces || []) {
    // 상태 연산이 나중에 덧붙인 도구에도 재열기·A2UI 수명 관리용 ID를 준다.
    s.id ||= turnId();
    if (s.target?.type === 'room') s.target = { type: 'room', roomId: app.state.roomId };
    else s.target = bindToolRoom(s.target, app.state.roomId);
    if (s.target?.type === 'draft' && !s.target.id && app.draft)
      s.target = { type: 'draft', id: app.draft.id };
  }
}

// 진행 중인 생성만 멈춘다. 이미 준비된 모델은 그대로 둔다.
export function interruptModel() {
  if (!pending) return;
  const { turn, design } = pending;
  pending = null;
  app.modelSeq++;
  interruptAI();
  app.busy = null;
  finishTurn(
    turn,
    { reply: design ? '집 전체 초안 만들기를 멈췄어요.' : '상담을 멈췄어요.', surfaces: [] },
    { engine: 'app' },
  );
}

// 답 생성과 사진 판별은 각각 멈춘다. 사진을 취소해도 Gemma 다운로드는 계속된다.
export function cancelModel() {
  if (pending) return interruptModel();
  if (app.busy?.kind !== 'vision') return;
  app.busy = null;
  stopAI('사진 판별을 취소했어요.', 'vision');
  app.ai.vision = 'off';
  setLaneDownload('vision', null);
  toast('사진 판별을 취소했어요.');
  emit();
}

// ---------- 직접 연 도구와 버튼 동작 ----------
const TOOL_TEXT = {
  'entry-door':
    '현관의 외벽을 고르고 집 밖으로 나가는 문을 놓아요. 폭과 위치·여는 방향은 2D와 3D에 함께 반영돼요.',
  recommendations: '가구를 어디에 쓸지 알려 주세요.',
  design: '집 전체 면적과 원하는 테마를 말해 주세요. 예: 100평 집 전체를 재팬디로 꾸며줘.',
  avatar:
    '키를 알려주면 가구와 같은 축척의 아바타를 세워요. 의자나 소파, 침대에는 앉히거나 눕혀 볼 수 있어요.',
  floorplan: '평면도에서 공간을 끌어 옮기고, 여기서 위치와 문 치수를 맞춰 보세요.',
  'room-size': '방 크기를 정해 볼까요? 숫자를 바로 고치거나 “가로 4m 세로 3m”처럼 말해도 돼요.',
  'room-type': '어떤 공간인가요? 유형을 바꾸면 직접 정한 치수는 그대로 두고 나머지만 바꿔요.',
  windows:
    '벽을 고르고 창 크기와 위치를 cm로 입력해 주세요. 집 전체와 배치 파일에도 함께 반영해요.',
  finishes: '벽과 바닥을 골라 보세요. 바꾸기 전과 후를 나란히 보여드려요.',
  catalog: '놓고 싶은 가구를 골라 주세요. 고르면 크기 초안이 방 안에 먼저 나타나요.',
  spaces: '공간마다 크기와 가구를 따로 저장해요. 최대 12개까지 만들 수 있어요.',
  items: '옮길 가구의 이름을 골라 주세요.',
  files: '배치는 파일로 저장하거나 불러올 수 있어요. 사진과 대화는 파일에 넣지 않아요.',
  ai: '이 기기에서 실행하는 모델이에요. 준비하지 않아도 기본 상담과 배치는 그대로 쓸 수 있어요.',
  help: '이렇게 쓰면 돼요.',
  impact: '겹친 공간과, 겹치거나 벽을 넘은 가구를 확인해요.',
  'furniture-size': '같은 종류의 다른 규격과 비교해 보세요.',
  'furniture-dims': '아는 치수만 고치면 돼요. 직접 입력한 값은 상담이나 모델이 바꾸지 않아요.',
  'furniture-color': '가구 색을 골라 보세요.',
  photo: '가구 사진을 올려 주세요.',
};
const TOOL_LABEL = {
  'entry-door': '현관문 설정',
  avatar: '내 키로 크기 비교',
  floorplan: '집 전체 보기',
  'room-size': '방 크기 열기',
  'room-type': '공간 유형 열기',
  finishes: '벽과 바닥 열기',
  catalog: '가구 고르기',
  spaces: '내 공간 열기',
  items: '가구 목록 열기',
  files: '저장과 불러오기',
  ai: 'AI 설정 열기',
  help: '사용 방법',
  impact: '배치 확인',
  'furniture-size': '규격 비교 열기',
  'furniture-dims': '치수 입력 열기',
  'furniture-color': '색상 열기',
};
export function openTool(kind, { echo = true, target, focusBody = false } = {}) {
  if (!Object.hasOwn(SURFACE_KINDS, kind)) return;
  revealConversation();
  const scope = SURFACE_KINDS[kind].scope;
  let t = target || (scope === 'furniture' ? app.target : roomTarget());
  if (scope === 'furniture' && !subject(t)) {
    kind = 'catalog';
    t = roomTarget();
  }
  if (echo)
    push({ role: 'user', text: TOOL_LABEL[kind] || SURFACE_KINDS[kind].title, action: true });
  const s = subject(t);
  if (t.type === 'draft' && s) t = { type: 'draft', id: s.id };
  push({
    role: 'assistant',
    text: scope === 'furniture' && s ? `${s.name}: ${TOOL_TEXT[kind]}` : TOOL_TEXT[kind],
    surfaces: [{ kind, target: t }],
    uiBy: 'user',
  });
  if (kind === 'avatar' && focusBody) app.view.bodyRequest = app.thread.at(-1).id;
  saveThread();
  persist();
  emit();
}

function comparisonEdit(change, { live = false, gesture = false } = {}) {
  const base = live && !gesture ? liveEdit?.before : null;
  const next = structuredClone(base || app.state);
  if (base) {
    const { grid, snap, dimensions } = app.state;
    Object.assign(next, { grid, snap, dimensions });
  }
  change(next);
  if (JSON.stringify(next) === JSON.stringify(app.state)) return;
  if (!gesture && !base) {
    snapshot();
    if (live && liveEdit) liveEdit.before = structuredClone(app.state);
  }
  Object.assign(app.state, next);
  commit();
}
export function updateAvatar(patch, id = app.selected, opts = {}) {
  try {
    comparisonEdit((s) => ops.setAvatar(s, patch, id), opts);
    if (patch.enabled === false) app.view.avatarBar = false;
  } catch (e) {
    toast(e.message);
    return e.message;
  }
}
// 앉히거나 눕힐 가구: 지금 고른 가구, 이미 쓰던 가구, 방에 있는 첫 가구 순으로 찾는다.
export function poseTarget(pose, prefer = app.selected) {
  const items = app.state.items.filter((i) => poseAccepts(pose, i));
  return (
    items.find((i) => i.id === prefer) ||
    items.find((i) => i.id === app.state.avatar.itemId) ||
    items[0] ||
    null
  );
}
export function setPose(pose, id) {
  const target = pose === 'standing' ? null : id || poseTarget(pose)?.id;
  const error = updateAvatar({ pose, enabled: true }, target);
  if (!error) {
    app.view.avatarBar = true;
    emit();
  }
  return error;
}
export function avatarHere() {
  return avatarLayout(app.state);
}
function avatarSentence() {
  const a = app.state.avatar,
    layout = avatarLayout(app.state);
  if (!a.enabled || !layout) return `키 ${a.height}cm 아바타를 숨겼어요.`;
  const where =
    layout.pose === 'standing'
      ? layout.outside
        ? '방 옆에 세웠어요. 끌어서 방 안으로 옮겨 보세요'
        : '방에 세웠어요'
      : `${layout.item.name}에 ${layout.pose === 'lying' ? '눕혔어요' : '앉혔어요'}`;
  return `키 ${a.height}cm 아바타를 ${where}.${layout.warnings[0] ? ` ${layout.warnings[0]}.` : ''}`;
}
// 방 위의 사람 버튼: 이 방에 아바타를 세우거나 숨긴다. 처음 세울 때는 대화에 키 도구를 함께 연다.
export function toggleAvatar() {
  if (avatarLayout(app.state)) return updateAvatar({ enabled: false });
  if (updateAvatar({ enabled: true, pose: 'standing' }, null)) return;
  app.selected = null;
  app.target = app.draft ? { type: 'draft' } : { type: 'room' };
  app.view.avatarBar = true;
  const last = [...app.thread].reverse().find((t) => t.surfaces?.length);
  if (last?.surfaces.some((x) => x.kind === 'avatar')) emit();
  else openTool('avatar');
}
export function pickAvatar() {
  app.selected = null;
  app.target = app.draft ? { type: 'draft' } : { type: 'room' };
  app.view.avatarBar = true;
  emit();
}
export function setRoomEditor(open) {
  app.view.roomEditor = open;
  if (open) {
    app.view.addSide = null;
    app.view.ghostRoom = null;
    app.view.door = null;
    if (innerWidth < DESKTOP_WIDTH) app.view.sheet = 'peek';
  }
  emit();
}
export function editSpace(id) {
  if (id && id !== app.state.roomId) switchSpace(id);
  setRoomEditor(true);
}
export function moveSpace(id, x, z, opts = {}) {
  try {
    comparisonEdit((s) => ops.moveSpace(s, id, x, z, { snap: !opts.exact }), opts);
  } catch (e) {
    if (!opts.live) toast(e.message);
    return e.message;
  }
}
// 대화로 받은 문 명령. 대상 문이 하나로 정해질 때만 바로 바꾸고, 아니면 집 전체 2D와 문 목록을 열어 고르게 한다.
function doorCommand({ action, width, roomHint }) {
  app.view.doorList = true;
  const rooms = spaces(app.state);
  const all = connections(rooms, app.state.floorplan);
  if (!all.length)
    return '아직 벽이 맞닿은 공간이 없어 문이 없어요. 집 전체에서 공간을 붙이면 그 사이에 문이 생겨요.';
  let scope = all;
  if (roomHint) {
    const between = /사이(?:의|에)?\s*$/.test(roomHint);
    const compact = (name) => name.replace(/\s+/g, '');
    const hint = compact(roomHint).replace(/(?:의|에있는)$/u, '');
    const names = rooms.filter((room) =>
      between ? roomNameSpan(roomHint, room.name) : compact(room.name) === hint,
    );
    const kinds = new Set(
      roomMentions(roomHint)
        .filter((m) => m.role !== 'neg' && (between || compact(m.name) === hint))
        .map((m) => m.type),
    );
    const matches = names.length ? names : rooms.filter((room) => kinds.has(room.room.type));
    if (matches.length !== (between ? 2 : 1))
      return '어느 방의 문인가요? 방 이름을 알려 주거나 아래 문 목록에서 골라 주세요.';
    scope = all.filter((link) => matches.every((room) => link.ids.includes(room.roomId)));
    if (!scope.length) return '말씀하신 곳에 연결 문이 없어요. 아래 문 목록에서 확인해 주세요.';
  }
  const wanted = scope.filter((link) => (action === 'open' ? link.closed : !link.closed));
  const here = roomHint ? [] : wanted.filter((link) => link.ids.includes(app.state.roomId));
  const target = here.length === 1 ? here[0] : wanted.length === 1 ? wanted[0] : null;
  if (!target || action === 'show' || (action === 'width' && !width)) {
    if (action === 'open' && !wanted.length) return '막아 둔 문이 없어요.';
    if (!wanted.length && action !== 'show')
      return '선택할 열린 문이 없어요. 아래 문 목록에서 확인해 주세요.';
    return target || action === 'show'
      ? '집 전체 2D를 열었어요. 문을 끌어 옮기고, 눌러서 폭과 여는 방향을 바꿀 수 있어요. 아래 문 목록에서 숫자로도 맞출 수 있어요.'
      : '문이 여러 개라 어느 문인지 알 수 없었어요. 집 전체 2D에서 문을 누르거나 아래 문 목록에서 골라 주세요.';
  }
  const [a, b] = target.ids,
    name = `${josa(target.names[0], '과/와')} ${target.names[1]} 사이 문`,
    patch =
      action === 'width'
        ? { width: width / 100 }
        : action === 'flip'
          ? { flip: !target.door.flip }
          : { closed: action === 'close' };
  comparisonEdit((s) => ops.setDoor(s, a, b, patch));
  app.view.door = null;
  if (action === 'width') return `${name}의 폭을 ${width}cm로 바꿨어요.`;
  if (action === 'flip') return `${name}이 반대쪽으로 열리게 바꿨어요.`;
  if (action === 'close')
    return `${josa(name, '을/를')} 막았어요. 아래 문 목록에서 다시 낼 수 있어요.`;
  return `${josa(name, '을/를')} 다시 냈어요.`;
}
// 문: 두 공간 사이 문의 위치·폭·여는 방향을 바꾸거나 막는다. 끄는 동안(live)은 기록을 남기지 않는다.
export function setDoor(a, b, patch, opts = {}) {
  try {
    comparisonEdit((s) => ops.setDoor(s, a, b, patch), opts);
    if (patch.closed) app.view.door = null;
  } catch (e) {
    if (!opts.live) toast(e.message);
    return e.message;
  }
}
export function setEntrance(id, patch, opts = {}) {
  return setDoor(id, OUTSIDE, patch, opts);
}
export function removeEntrance(id) {
  comparisonEdit((s) => ops.removeEntrance(s, id));
  app.view.door = null;
}
export function closeDoor(a, b) {
  const names = [a, b].map((id) =>
    id === OUTSIDE ? '집 밖' : spaces(app.state).find((r) => r.roomId === id)?.name,
  );
  if (setDoor(a, b, { closed: true })) return;
  app.view.doorList = true;
  event(
    `${josa(names[0], '과/와')} ${names[1]} 사이 문을 막았어요. 집 전체 도구의 문 목록에서 다시 낼 수 있어요`,
  );
  persist();
  emit();
}
// 집 전체 도구의 문 목록을 펼쳐 둘지. 문을 막거나 대화로 문을 말하면 펼친다.
export function setDoorList(open) {
  if (app.view.doorList === !!open) return;
  app.view.doorList = !!open;
  emit();
}
// 집 전체 2D에서 고른 문. 고르면 문 위에 폭·방향·막기 막대가 뜬다.
export function pickDoor(ids) {
  const next = ids ? [...ids] : null;
  if (!next && !app.view.door && !app.view.addSide) return;
  app.view.door = next;
  app.view.avatarBar = false;
  app.view.addSide = null;
  app.view.ghostRoom = null;
  emit();
}

export function attachBathroom() {
  try {
    comparisonEdit((s) => ops.attachBathroom(s));
    event('화장실을 방 옆에 붙였어요. 변기, 세면대, 샤워부스는 가구처럼 옮기거나 뺄 수 있어요');
    persist();
    emit();
  } catch (e) {
    toast(e.message);
  }
}

function confirmFurnitureUse(turn) {
  if (
    !turn?.confirmation ||
    turn !== app.thread.at(-1) ||
    turn.roomId !== app.state.roomId ||
    app.busy ||
    app.fileLoading ||
    app.photoLoading
  )
    return;
  const { types, text, activity } = turn.confirmation;
  push({ role: 'user', text: activity + ' 용도예요', action: true });
  finishTurn(push({ role: 'assistant', text: '' }), offerFurniture(text, types), { engine: 'app' });
}

export function suggestionApplies(suggestion, turn) {
  return (
    !suggestion.itemId ||
    (turn?.roomId === app.state.roomId &&
      app.target.type === 'item' &&
      app.target.id === suggestion.itemId &&
      !!subject())
  );
}
export function runSuggestion(sug, turn) {
  if (!suggestionApplies(sug, turn)) return;
  if (sug.action === 'confirm-use') {
    const last = app.thread.at(-1);
    if (last?.suggestions?.includes(sug)) return confirmFurnitureUse(last);
    return;
  }
  // 공간 지우기는 마지막 답의 단추일 때만 실행한다. 지난 답의 단추로 다른 배치를 지우지 않게 한다.
  if (sug.action === 'delete-space') {
    const last = app.thread.at(-1);
    if (!last?.suggestions?.includes(sug) || app.busy) return;
    push({ role: 'user', text: sug.label, action: true });
    return deleteSpace(sug.arg);
  }
  if (sug.action === 'draft' && (!sug.photoId || sug.photoId !== app.photo?.surfaceId)) {
    toast('이전 사진의 후보예요. 지금 사진에서 종류를 골라 주세요.');
    return;
  }
  if (sug.text) return send(sug.text);
  if (sug.action === 'place') return placeDraft(sug.label);
  if (sug.action === 'place-all') return placeDraft(sug.label, 'place-all');
  if (sug.action === 'catalog') return openTool('catalog');
  if (sug.action === 'tool' && sug.arg) return openTool(sug.arg);
  if (sug.action === 'photo') return pickPhoto();
  if (sug.action === 'relocate') return relocate();
  if (sug.action === 'draft' && sug.arg) return createDraft(sug.arg, { via: 'photo' });
}

export function recommendationFor(surfaceId) {
  const turn = app.thread.findLast((t) =>
    t.surfaces?.some((s) => s.id === surfaceId && s.kind === 'recommendations'),
  );
  if (!turn?.recommendation) return null;
  const active =
    app.thread.at(-1) === turn &&
    app.state.roomId === turn.roomId &&
    !app.busy &&
    !app.fileLoading &&
    !app.photoLoading;
  return { ...turn.recommendation, active };
}

export function chooseRecommendation(surfaceId, type) {
  const rec = recommendationFor(surfaceId);
  if (!rec?.active || !rec.types.includes(type)) return;
  push({ role: 'user', action: true, text: TYPES[type].name + ' 고르기' });
  finishTurn(push({ role: 'assistant', text: '' }), purposeDraft(rec.text, type), {
    engine: 'app',
  });
}

// 놓지 않은 초안을 버린다. 배치는 바뀌지 않으므로 실행 취소 기록에 남기지 않는다. 기다리던 초안이 있으면 이어서 띄운다.
function discardDraftInto(turn) {
  const d = app.draft;
  if (!d) {
    turn.text = '지울 초안이 없어요.';
    return;
  }
  app.draft = null;
  const next = app.queue.shift();
  if (next) {
    app.draft = next;
    app.selected = null;
    app.target = { type: 'draft' };
    turn.text = `${nameOf(d)} 초안을 지웠어요. 이어서 ${nameOf(next)} 초안을 띄웠어요.`;
    turn.surfaces.push({ kind: 'furniture-size', target: { type: 'draft', id: next.id } });
    turn.suggestions = [
      { label: '방에 놓기', action: 'place', primary: true },
      { label: '다른 가구', action: 'catalog' },
    ];
  } else {
    if (app.target.type === 'draft') app.target = { type: 'room' };
    turn.text = `${nameOf(d)} 초안을 지웠어요. 방은 그대로예요.`;
    turn.suggestions = [{ label: '다른 가구', action: 'catalog' }];
  }
}
export function discardDraft() {
  if (!app.draft || (photoCaptionBusy() && app.draft.id === app.busy.photoDraftId)) return;
  push({ role: 'user', text: '초안 취소', action: true });
  const turn = push({ role: 'assistant', text: '' });
  discardDraftInto(turn);
  fixRoomTargets(turn);
  persist();
  emit();
}
function retryPlacement(turn) {
  turn.suggestions = [
    { label: '하나만 놓기', action: 'place', primary: true },
    { label: '모두 다시 놓기', action: 'place-all' },
  ];
}

export function placeDraft(label = '방에 놓기', action = 'place') {
  if (photoCaptionBusy() && app.draft?.id === app.busy.photoDraftId) return;
  push({ role: 'user', text: label, action: true });
  const turn = push({ role: 'assistant', text: '' });
  try {
    if (action === 'place-all') placeAllInto(turn);
    else placeDraftInto(turn);
  } catch (e) {
    turn.text = e.message;
    turn.tone = 'error';
    if (action === 'place-all') retryPlacement(turn);
  }
  fixRoomTargets(turn);
  persist();
  emit();
}

export function createDraft(type, { via = 'catalog' } = {}) {
  if (!Object.hasOwn(TYPES, type)) return;
  const photo = via === 'photo' ? app.photo : null;
  if (photo && photoCaptionBusy()) return;
  if (photo?.roomId && photo.roomId !== app.state.roomId) {
    toast('사진을 보낸 공간으로 돌아온 뒤 종류를 골라 주세요.');
    return;
  }
  const previous = photo && app.draft?.id === photo.draftId ? app.draft : null;
  if (previous?.type === type) {
    photo.chosenType = type;
    emit();
    return;
  }
  if (app.busy?.kind === 'vision') cancelModel();
  const item = makeItem(type);
  if (previous) {
    for (let i = 0; i < 3; i++)
      if (String(previous.sources[i]).startsWith('사용자')) {
        item.dims[i] = previous.dims[i];
        item.sources[i] = previous.sources[i];
      }
    item.color = previous.color;
  }
  item.name = TYPES[type].name;
  app.draft = item;
  app.queue = [];
  app.selected = null;
  app.target = { type: 'draft' };
  push({
    role: 'user',
    text:
      via === 'photo' ? `${josa(TYPES[type].name, '으로/로')} 잡기` : `${TYPES[type].name} 고르기`,
    action: true,
  });
  if (via === 'photo')
    for (let i = 0; i < 3; i++)
      if (!String(item.sources[i]).startsWith('사용자')) item.sources[i] = '사진 유형 기본값';
  const turn = push({
    role: 'assistant',
    text: `${TYPES[type].name} 초안을 방 안에 먼저 띄웠어요. 규격을 고르거나 아는 치수를 말해 주세요.`,
    photoId: photo?.surfaceId,
    surfaces: [{ kind: 'furniture-size', target: { type: 'draft', id: item.id } }],
    suggestions: [
      { label: '방에 놓기', action: 'place', primary: true },
      { label: '치수 말하기', text: `${TYPES[type].name} 가로 ` },
      { label: '색 바꾸기', text: `${TYPES[type].name} 색을 바꾸고 싶어` },
    ].filter((x) => via === 'catalog' || x.action),
    receipt: [{ label: '새 초안', to: `${TYPES[type].name} ${dimsText(item.dims)}cm` }],
  });
  persist();
  emit();
  if (photo) {
    photo.draftId = item.id;
    photo.chosenType = type;
    photo.roomId ||= app.state.roomId;
    return applyPhotoCaption(photo, turn);
  }
}

export function relocate(label = '겹친 가구 정리') {
  push({ role: 'user', text: label, action: true });
  const turn = push({ role: 'assistant', text: '' });
  runAction('relocate', null, turn);
  fixRoomTargets(turn);
  persist();
  emit();
}

// 실제로 바꾼 첫 값부터 기록한다. 뒤에 이어 친 숫자도 처음 배치에 적용한다.
export function beginEdit(key) {
  if (liveEdit?.key !== key) liveEdit = { key, before: null };
}
export function endEdit() {
  liveEdit = null;
}
function commit({ silent = false } = {}) {
  persist();
  if (!silent) emit();
}

// 실패한 방 크기 변경은 배치와 실행 취소 기록을 건드리지 않는다.
function editRoom(make, { live = false } = {}) {
  try {
    comparisonEdit((s) => ops.setRoom(s, make(s.room)), { live });
  } catch (e) {
    if (!live) toast(e.message);
    return e.message;
  }
}
export function setRoomDim(key, value, opts = {}) {
  return editRoom((room) => ops.roomWithDims(room, { [key]: value }), opts);
}
export function setRoomPreset(index) {
  return editRoom((room) => ops.roomWithPreset(room, index));
}
export function setRoomType(type) {
  return editRoom((room) => ops.roomWithType(room, type));
}
export function updateSpace({ name, type = app.state.room.type, dims }) {
  try {
    const next = structuredClone(app.state);
    const patch = Object.fromEntries(
      Object.entries(dims).filter(([key, value]) => value !== next.room[key]),
    );
    if (type !== next.room.type || Object.keys(patch).length) {
      const room = type === next.room.type ? next.room : ops.roomWithType(next.room, type);
      for (const key of ['w', 'd', 'h']) {
        room[key] = next.room[key];
        room.sources[key] = next.room.sources[key];
      }
      ops.setRoom(next, ops.roomWithDims(room, patch));
    }
    if (name !== undefined && name.trim() !== app.state.name) ops.renameSpace(next, name);
    if (JSON.stringify(next) === JSON.stringify(app.state)) return;
    snapshot();
    Object.assign(app.state, next);
    commit();
  } catch (e) {
    return e.message;
  }
}
// 집 전체 스타일: 모든 공간의 벽·바닥·가구 색을 한 번에 바꾸고 실행 취소 한 번으로 되돌린다.
export function applyHouseStyle(key) {
  cancelModel();
  finishSceneGesture(true);
  finishWindowGesture(true);
  let result;
  try {
    result = ops.applyHouseStyle(app.state, key);
  } catch (e) {
    toast(e.message);
    return e.message;
  }
  const name = THEMES[key].name;
  const { walls, floors, items } = result.count;
  if (!walls && !floors && !items) {
    toast(`이미 ${name} 스타일이에요.`);
    return null;
  }
  snapshot();
  Object.assign(app.state, result.state);
  app.view.lastFinish = null;
  app.view.lastStyle = key;
  push({
    role: 'event',
    text: `${name} 스타일을 집 전체에 적용했어요. 벽 ${walls}곳, 바닥 ${floors}곳, 가구 ${items}개를 바꿨어요. 실행 취소로 되돌릴 수 있어요.`,
  });
  commit();
  return null;
}
export function setFinish(key, color) {
  if (app.state.room[key] === color) return;
  const before = app.state.room;
  const error = editRoom((room) => ops.roomWithFinish(room, key, color));
  if (!error) rememberFinish(before);
}
function editWindow(change, { live = false, inline = false } = {}) {
  try {
    const next = structuredClone(app.state);
    change(next);
    if (!live) snapshot();
    Object.assign(app.state, next);
    commit();
  } catch (e) {
    if (!inline) toast(e.message);
    return e.message;
  }
}
export const addWindow = (wall) => editWindow((s) => ops.addWindow(s, wall));
export const setWindow = (id, patch, opts) => editWindow((s) => ops.setWindow(s, id, patch), opts);
export const removeWindow = (id) => editWindow((s) => ops.removeWindow(s, id));
// 포인터 한 번의 조작을 실행 취소 한 번으로 묶고, 취소·무효 이동은 기록을 남기지 않는다.
export function beginWindowGesture(id) {
  finishSceneGesture(true);
  finishWindowGesture(true);
  if (!app.state.room.windows?.some((w) => w.id === id)) return;
  windowGesture = {
    id,
    roomId: app.state.roomId,
    windows: structuredClone(app.state.room.windows),
  };
  if (liveEdit) liveEdit.before = null;
}
export function dragWindow(patch) {
  const g = windowGesture;
  if (!g || g.roomId !== app.state.roomId) return '다른 공간으로 이동했어요.';
  try {
    const next = structuredClone(app.state);
    ops.setWindow(next, g.id, patch);
    if (JSON.stringify(next.room) === JSON.stringify(app.state.room)) return;
    Object.assign(app.state, next);
    emit();
  } catch (e) {
    return e.message;
  }
}
function settleWindowGesture(cancel = false) {
  const g = windowGesture;
  if (!g) return false;
  windowGesture = null;
  const s = app.state;
  if (g.roomId === s.roomId && JSON.stringify(g.windows) !== JSON.stringify(s.room.windows)) {
    const room = { ...s.room, windows: g.windows };
    if (cancel) s.room = room;
    else recordSnapshot(JSON.stringify({ ...s, room }));
  }
  return true;
}
export function finishWindowGesture(cancel = false) {
  if (!settleWindowGesture(cancel)) return false;
  persist();
  emit();
  return true;
}
function rememberFinish(room) {
  app.view.lastFinish = {
    roomId: app.state.roomId,
    before: { wallColor: room.wallColor, floorColor: room.floorColor },
  };
}
export function renameRoom(name) {
  if ((String(name).trim().slice(0, 100) || '나의 방') === app.state.name) return;
  snapshot();
  ops.renameSpace(app.state, name);
  commit();
}

function editSubject(target, change, { live = false } = {}) {
  const s = subject(target);
  if (!s) return;
  if (target.type === 'item') {
    comparisonEdit(
      (state) => {
        const next = structuredClone(state.items.find((item) => item.id === s.id));
        change(next);
        ops.updateItem(state, s.id, next);
      },
      { live },
    );
    return;
  }
  const next = structuredClone(s);
  change(next);
  app.draft = updatedDraft(s, next);
  commit();
}
export function setItemDim(target, i, value, opts) {
  if (!(value >= 1 && value <= 1500)) throw Error('치수는 1~1500cm로 입력해주세요.');
  editSubject(
    target,
    (a) => {
      a.dims[i] = Math.round(value * 10) / 10;
      a.sources[i] = '사용자 설정';
    },
    opts,
  );
}
export function setItemPreset(target, index) {
  editSubject(target, (a) => {
    const p = TYPES[a.type].presets[index];
    a.dims = [...p.dims];
    a.sources = a.dims.map(() => `사용자 선택(${p.label})`);
  });
}
export function setItemColor(target, color) {
  editSubject(target, (a) => {
    a.color = color;
  });
}
export function setItemType(target, type) {
  editSubject(target, (a) => {
    const fresh = makeItem(type);
    a.type = type;
    a.name = TYPES[type].name;
    a.dims = fresh.dims;
    a.sources = [DEFAULT_SOURCE, DEFAULT_SOURCE, DEFAULT_SOURCE];
  });
}
export function setItemName(target, name) {
  editSubject(target, (a) => {
    a.name = String(name).trim().slice(0, 100) || TYPES[a.type].name;
  });
}
// 도면 위 도구 막대에서 한 동작은 대화에 짧은 기록으로 남긴다.
export function itemAction(action, id = app.selected) {
  const item = app.state.items.find((a) => a.id === id);
  if (!item) return;
  const prevTarget = app.target;
  app.target = { type: 'item', id };
  const turn = { receipt: [], surfaces: [], suggestions: [], text: '' };
  try {
    runAction(action, action === 'rotate' ? { deg: 90 } : null, turn);
  } catch (e) {
    app.target = prevTarget;
    return toast(e.message);
  }
  event(turn.text);
  persist();
  emit();
}

export function removeById(id) {
  itemAction('delete', id);
}

// ---------- 공간 ----------
export function switchSpace(id, { keepThreadPosition = false } = {}) {
  finishSceneGesture(true);
  finishWindowGesture(true);
  if (id === app.state.roomId) return;
  if (liveEdit) liveEdit.before = null;
  app.view.addSide = null;
  app.view.ghostRoom = null;
  app.view.door = null;
  app.view.preview = null;
  ops.switchSpace(app.state, id);
  app.selected = null;
  app.target = app.draft ? { type: 'draft' } : { type: 'room' };
  const moved = spaceEvent();
  if (keepThreadPosition) app.view.keepThreadPositionFor = moved.id;
  persist();
  emit();
}
// 벽의 + 손잡이로 공간을 붙이는 중인 벽과, 고르기 전에 도면에 미리 보여 줄 자리.
export function pickAddSide(side) {
  app.view.addSide = side || null;
  app.view.ghostRoom = null;
  app.view.door = null;
  if (side) app.view.roomEditor = false;
  emit();
}
export function previewSpace(type, side = app.view.addSide) {
  const size = type && side ? makeRoom(type) : null,
    at = size && ops.sideSlot(app.state, side, size);
  const next = at ? { type, x: at.x, z: at.z, w: size.w, d: size.d } : null;
  if (JSON.stringify(next) === JSON.stringify(app.view.ghostRoom)) return;
  app.view.ghostRoom = next;
  emit();
}
export const spaceSize = (type) => {
  const r = makeRoom(type);
  return `${r.w} × ${r.d}m`;
};
// 그 벽에 붙일 수 있는 공간 유형.
export function spaceFits(type, side) {
  return !!ops.sideSlot(app.state, side, makeRoom(type));
}
// 고르는 동안 도면이 미리 보기까지 담도록 비워 둘 자리: 그 벽에 붙일 수 있는 공간 중 가장 큰 가로·세로.
export function addReserve() {
  const side = app.view.addSide;
  if (!side) return null;
  const sizes = Object.keys(ROOM_TYPES)
    .map((type) => makeRoom(type))
    .filter((size) => ops.sideSlot(app.state, side, size));
  if (!sizes.length) return null;
  return {
    side,
    w: Math.max(...sizes.map((r) => r.w)),
    d: Math.max(...sizes.map((r) => r.d)),
  };
}
export function freeSides() {
  if (spaces(app.state).length >= 12) return [];
  const smallest = makeRoom('bathroom');
  return Object.keys(ops.SIDES).filter((side) => ops.sideSlot(app.state, side, smallest));
}
export function addSpace(type, { side = null } = {}) {
  try {
    const from = app.state.name;
    const next = structuredClone(app.state);
    ops.addSpace(next, type, side, { anchor: next.roomId });
    snapshot();
    Object.assign(app.state, next);
    app.selected = null;
    app.view.addSide = null;
    app.view.ghostRoom = null;
    app.target = app.draft ? { type: 'draft' } : { type: 'room' };
    push({
      role: 'user',
      text: side
        ? `${from} ${ops.SIDES[side]}에 ${ROOM_TYPES[type].name} 붙이기`
        : `${ROOM_TYPES[type].name} 추가`,
      action: true,
    });
    push({
      role: 'assistant',
      text: side
        ? `${josa(app.state.name, '을/를')} ${from} ${ops.SIDES[side]}에 붙였어요. 끌어서 옮길 수 있고, 크기를 알려주면 바로 맞출게요.`
        : `${josa(app.state.name, '을/를')} 새로 만들었어요. 크기를 알려주면 바로 맞출게요.`,
      surfaces: [{ kind: 'room-size', target: roomTarget() }],
      receipt: [{ label: '새 공간', to: app.state.name }],
      suggestions: [{ label: '가구 고르기', action: 'catalog' }],
    });
    persist();
    emit();
  } catch (e) {
    toast(e.message);
  }
}
// 집 전체에서 고른 공간을 통째로 90° 돌린다. 가구와 아바타가 함께 돌고, 옆 공간은 겹치지 않게 비킨다.
function rotateLayout(id) {
  const next = structuredClone(app.state);
  const result = ops.rotateSpace(next, id);
  snapshot();
  Object.assign(app.state, next);
  app.view.door = null;
  return result;
}
export function rotateSpace(id = app.state.roomId) {
  try {
    const r = rotateLayout(id);
    event(
      `${josa(r.name, '을/를')} 90° 돌렸어요. 가로 ${r.w}m, 세로 ${r.d}m${r.moved.length ? '. 옆 공간은 겹치지 않게 옮겼어요' : ''}`,
    );
    persist();
    emit();
  } catch (e) {
    toast(e.message);
    return e.message;
  }
}
export function deleteSpace(id) {
  try {
    const next = structuredClone(app.state);
    const name = ops.deleteSpace(next, id);
    snapshot();
    Object.assign(app.state, next);
    app.selected = null;
    app.target = app.draft ? { type: 'draft' } : { type: 'room' };
    event(`${josa(name, '을/를')} 삭제했어요. 되돌리기로 복구할 수 있어요`);
    persist();
    emit();
  } catch (e) {
    toast(e.message);
  }
}
export function clearItemsAction() {
  push({ role: 'user', text: '가구 비우기', action: true });
  const turn = push({ role: 'assistant', text: '' });
  runAction('clear', null, turn);
  persist();
  emit();
}
export function loadExampleAction() {
  push({ role: 'user', text: '예시 방 불러오기', action: true });
  const turn = push({ role: 'assistant', text: '' });
  runAction('example', null, turn);
  fixRoomTargets(turn);
  persist();
  emit();
}

// ---------- 보기 설정 ----------
function revealConversation() {
  if (innerWidth >= DESKTOP_WIDTH) app.view.collapsed = false;
  else if ((window.visualViewport?.height || innerHeight) < 500) app.view.sheet = 'full';
  else if (app.view.sheet === 'peek') app.view.sheet = 'half';
}
export function toggle(key) {
  app.state[key] = !app.state[key];
  commit();
}
// 3D를 켜면 집 전체부터 보여 준다. 공간이 하나뿐이면 집 전체와 같으므로 바로 그 방을 편집한다.
// 평면도 위에 떠 있던 가구 막대, 문 막대, 방 추가 미리보기는 닫는다.
export function setThree(on) {
  app.view.three = on;
  if (!on) app.view.walk = null;
  app.view.threeRoom = on && spaces(app.state).length === 1;
  if (on) {
    app.selected = null;
    app.view.door = null;
    app.view.avatarBar = false;
    if (app.view.addSide) pickAddSide(null);
  }
  emit();
}
// 3D에서 고른 방 하나만 띄워 가구와 아바타를 끌어 옮기고 창문을 조절한다.
export function setThreeRoom(on) {
  app.view.threeRoom = on;
  if (on) app.view.walk = null;
  app.selected = null;
  app.view.avatarBar = false;
  if (app.target.type === 'item') app.target = app.draft ? { type: 'draft' } : { type: 'room' };
  emit();
}
// 1인칭 걷기: 집 전체를 3D로 띄우고 내 키 높이 눈으로 걷는다. 장면이 준비되면 Stage가 WalkMode를 켠다.
export function startWalk({ record = false, gapTarget = null } = {}) {
  dismissToast();
  const returnView = { three: app.view.three, threeRoom: app.view.threeRoom };
  const height = app.state.avatar?.height || 170;
  app.view.three = true;
  app.view.threeRoom = false;
  app.selected = null;
  app.view.door = null;
  app.view.avatarBar = false;
  app.view.menu = null;
  if (app.view.addSide) pickAddSide(null);
  const eye = Math.round(eyeHeight(height) * 100);
  app.view.walk = {
    returnView,
    record,
    gapTarget,
    pose: 'standing',
    seat: null,
    eye,
    stand: eye,
    height,
    room: null,
    locked: false,
    note: null,
    finder: false,
  };
  app.view.walkRecent ??= loadRecent();
  emit();
}
export function stopWalk() {
  if (!app.view.walk) return;
  const { three, threeRoom } = app.view.walk.returnView;
  app.view.walk = null;
  app.view.three = three;
  app.view.threeRoom = three && (threeRoom || spaces(app.state).length === 1);
  emit();
}
// 걷는 장면이 자세·눈높이·있는 방을 알린다.
export function walkStatus(next) {
  if (!app.view.walk) return;
  app.view.walk = { ...app.view.walk, ...next };
  emit();
}
// 1인칭 편집. 장면은 바라본 자리(공간 가운데 기준 m)만 넘기고 판정·저장은 여기서 한다.
export function walkCheck(args) {
  try {
    const r = ops.walkPlacement(app.state, args);
    return {
      status: r.status,
      reason: ops.WALK_REASONS[r.status] || null,
      note: r.note || null,
      room: r.roomName,
      x: r.item?.x,
      z: r.item?.z,
    };
  } catch (e) {
    return { status: 'error', reason: e.message };
  }
}
export function walkPlace(args) {
  let r;
  try {
    r = ops.walkPlacement(app.state, args);
  } catch (e) {
    return { status: 'error', reason: e.message };
  }
  if (r.status !== 'fits') return { status: r.status, reason: ops.WALK_REASONS[r.status] };
  cancelModel();
  snapshot();
  Object.assign(app.state, r.state);
  app.selected = null;
  commit();
  const moved =
    args.id && args.from !== args.to ? `${josa(r.roomName, '으로/로')} 옮겼어요` : '놓았어요';
  return {
    status: 'fits',
    message: `${josa(r.item.name, '을/를')} ${moved}.${r.note ? ` ${r.note}` : ''} 실행 취소로 되돌릴 수 있어요.`,
  };
}
export function walkRemove(roomId, id) {
  let r;
  try {
    r = ops.walkRemove(app.state, roomId, id);
  } catch (e) {
    return e.message;
  }
  cancelModel();
  snapshot();
  Object.assign(app.state, r.state);
  if (app.selected === id) app.selected = null;
  commit();
  return `${josa(r.item.name, '을/를')} 뺐어요. 실행 취소로 되살릴 수 있어요.`;
}
// 아래 칸의 새 가구를 들고 시작한다(1~9와 같다). 7~9는 가구 찾기로 최근에 고른 가구다.
export function walkHotbar(slot) {
  const walker = app.scenes.three?.walkMode;
  if (!walker || slot < 0 || slot >= SLOT_COUNT) return;
  const pick = slotPick(slot, app.view.walkRecent || []);
  if (pick) walker.holdPick(pick);
  else
    walker.status(
      `${slot + 1}번 칸은 비어 있어요. B로 가구 찾기를 열어 고르면 ${HOTBAR.length + 1}~${SLOT_COUNT}번 칸에 남아요.`,
    );
}
// 1인칭 꾸미기. 여는 동안 걷기를 멈추고 바로 뒤 장면에서 바뀐 색을 본다.
// target: 장면이 알려 준 서 있는 공간과 바라본 가구({ id, roomId, name }).
export function openWalkPaint(target) {
  const walker = app.scenes.three?.walkMode;
  if (!app.view.walk || app.view.walk.finder || app.view.walk.paint || !walker) return;
  if (!spaces(app.state).some((r) => r.roomId === target?.roomId)) {
    walker.status('꾸밀 방 안으로 먼저 들어가 주세요.');
    return;
  }
  walker.pause();
  app.view.walk = { ...app.view.walk, paint: { roomId: target.roomId, aim: target.aim || null } };
  emit();
}
export function closeWalkPaint() {
  if (!app.view.walk?.paint) return;
  app.view.walk = { ...app.view.walk, paint: null };
  app.scenes.three?.walkMode?.resume();
  emit();
}
function walkRecolor(change) {
  let r;
  try {
    r = change(app.state);
  } catch (e) {
    toast(e.message);
    return e.message;
  }
  if (!r.changed) return null;
  cancelModel();
  snapshot();
  Object.assign(app.state, r.state);
  app.view.lastFinish = null;
  commit();
  return null;
}
// 꾸미기 창에서 고른 색. 한 번 누를 때마다 실행 취소 한 번으로 되돌린다.
export function walkPaintFinish(key, color) {
  const p = app.view.walk?.paint;
  if (p) return walkRecolor((s) => ops.walkFinish(s, p.roomId, key, color));
}
export function walkPaintItem(color) {
  const a = app.view.walk?.paint?.aim;
  if (a) return walkRecolor((s) => ops.walkColor(s, a.roomId, a.id, color));
}
// 1인칭 가구 찾기. 여는 동안 마우스 잠금을 풀고 걷기를 멈춘다.
export function openWalkFinder() {
  const walker = app.scenes.three?.walkMode;
  if (!app.view.walk || app.view.walk.finder || app.view.walk.paint || !walker?.editable()) return;
  walker.pause();
  app.view.walk = { ...app.view.walk, finder: true };
  emit();
}
// lock: 크기를 눌러 닫을 때. 열 때 마우스가 잠겨 있었으면 다시 잠근다(사용자 동작 안에서만 잠글 수 있다).
export function closeWalkFinder({ lock = false } = {}) {
  if (!app.view.walk?.finder) return;
  app.view.walk = { ...app.view.walk, finder: false };
  app.scenes.three?.walkMode?.resume({ lock });
  emit();
}
// 찾기에서 고른 규격을 들고 걷기로 돌아간다. 고른 규격은 도구의 7~9번 칸에 남는다.
export function walkHold(pick) {
  const walker = app.scenes.three?.walkMode;
  if (!walker || !pick) return;
  app.view.walkRecent = addRecent(app.view.walkRecent || [], pick);
  saveRecent(app.view.walkRecent);
  walker.holdPick(pick);
  closeWalkFinder({ lock: true });
}
export function reviewFilm(film) {
  if (!film) {
    toast('녹화한 화면이 없어요. 잠시 걸은 뒤 녹화를 마쳐 주세요.');
    return;
  }
  app.scenes.three?.walkMode?.pause();
  app.view.film = film;
  emit();
}
export function closeFilm() {
  app.view.film = null;
  app.scenes.three?.walkMode?.resume();
  emit();
}
export function setSheet(sheet) {
  app.view.sheet = sheet;
  emit();
}
export function setCollapsed(v) {
  app.view.collapsed = v;
  emit();
}
export function setMenu(menu) {
  app.view.menu = app.view.menu === menu ? null : menu;
  emit();
}

// ---------- 파일 ----------
function download(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}
export async function exportGLB() {
  if (app.view.exportingGLB) return;
  app.view.exportingGLB = true;
  try {
    const state = JSON.parse(JSON.stringify(savedLayout()));
    toast('집 전체를 3D 모델로 만드는 중이에요.');
    const { houseGLB } = await import('../export-glb.js');
    const url = URL.createObjectURL(await houseGLB(state));
    download(url, '룸꾸-집-전체.glb');
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast('3D 모델을 저장했어요. 룸꾸에서 다시 열려면 배치 파일도 저장해 주세요.');
  } catch {
    toast('3D 모델을 만들지 못했어요. 배치 파일을 저장하고 다시 시도해 주세요.');
  } finally {
    app.view.exportingGLB = false;
    emit();
  }
}
export function exportJSON() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(savedLayout(), null, 2)], { type: 'application/json' }),
  );
  download(url, `${app.state.name || '룸꾸'}-배치.json`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('배치 파일을 저장했어요. 다른 기기에서 불러올 수 있어요.');
}
let fileReadSeq = 0;
export function cancelImport() {
  if (!app.fileLoading) return;
  fileReadSeq++;
  app.fileLoading = false;
  app.fileError = '';
  toast('배치 불러오기를 취소했어요.');
}
export async function importJSON(file) {
  if (!file) return;
  const seq = ++fileReadSeq;
  const stamp = () => JSON.stringify([designBase(), app.state.roomId, app.draft, app.queue]);
  const before = stamp();
  app.fileLoading = true;
  app.fileError = '';
  emit();
  try {
    if (file.size > 5e6) throw Error('배치 파일은 5MB 이하로 선택해주세요.');
    const next = loadState(JSON.parse(await file.text()));
    if (seq !== fileReadSeq) return;
    if (stamp() !== before)
      throw Error(
        '파일을 읽는 동안 직접 고친 배치를 유지했어요. 다시 불러오면 파일의 배치로 바꿔요.',
      );
    // 불러오기 전에 시작한 상담·사진의 결과가 새 파일에 섞이지 않게 한다.
    if (pending) {
      const { turn } = pending;
      pending = null;
      app.modelSeq++;
      interruptAI();
      turn.status = 'done';
      turn.engine = 'app';
      turn.text = '배치 파일을 불러와 이전 상담을 멈췄어요.';
    }
    if (app.busy?.kind === 'model') app.busy = null;
    if (app.busy?.kind === 'vision') cancelModel();
    finishSceneGesture(true);
    finishWindowGesture(true);
    snapshot();
    Object.assign(app.state, next);
    app.selected = null;
    app.draft = null;
    app.queue = [];
    app.design = null;
    app.target = { type: 'room' };
    app.photo = null;
    endPhotoRead();
    app.photoError = '';
    Object.assign(app.view, {
      preview: null,
      door: null,
      doorList: false,
      roomEditor: false,
      addSide: null,
      ghostRoom: null,
      avatarBar: false,
      menu: null,
    });
    event(`배치 파일에서 공간 ${spaces(app.state).length}개를 불러왔어요`);
    persist();
    emit();
    toast('배치를 불러왔어요.');
  } catch (e) {
    if (seq !== fileReadSeq) return;
    app.fileError =
      e instanceof SyntaxError
        ? '배치 JSON 형식을 읽지 못했어요. 룸꾸에서 저장한 배치 파일을 선택해 주세요.'
        : e.message;
    toast(
      app.view.walk || app.view.collapsed
        ? '불러오기 실패 · ' + app.fileError
        : '배치 불러오기 실패 · 기존 배치를 유지했어요.',
    );
  } finally {
    if (seq === fileReadSeq) {
      app.fileLoading = false;
      emit();
    }
  }
}
// 이 브라우저에 저장한 배치, 대화, 되돌리기 기록을 지우고 가구 없는 빈 방 하나로 시작한다. 모델 설정은 남긴다.
export function startOver() {
  saveComparison(true);
  finishSceneGesture(true);
  finishWindowGesture(true);
  if (liveEdit) liveEdit.before = null;
  const next = floorplanView(validateState(freshState()));
  for (const k of Object.keys(app.state)) if (!(k in next)) delete app.state[k];
  Object.assign(app.state, next);
  app.history = [];
  app.future = [];
  app.selected = null;
  Object.assign(app.view, {
    preview: null,
    door: null,
    doorList: false,
    roomEditor: false,
    addSide: null,
    ghostRoom: null,
    avatarBar: false,
    menu: null,
    three: false,
  });
  // 대화, 초안, 사진, 진행 중인 상담을 비우고 저장까지 한다.
  clearThread();
  toast('빈 방으로 새로 시작했어요.');
}
export function exportPNG() {
  try {
    // 3D로 보는 중이면 3D 장면을 저장한다. 3D에서는 이름표를 숨기므로 그림에도 넣지 않는다.
    const three = app.view.three && app.scenes.three;
    const url = three ? three.png() : app.scenes.house?.png(app.scenes.tags?.() || []);
    if (!url) throw Error('현재 화면을 저장하지 못했어요.');
    download(url, three ? '집 전체-3D.png' : '집 전체-배치.png');
    toast('지금 보이는 배치 화면을 저장했어요.');
  } catch (e) {
    toast(e.message);
  }
}

// ---------- 사진 ----------
let photoInput = null;
let photoRead = null;
function endPhotoRead() {
  const read = photoRead;
  photoRead = null;
  app.photoLoading = false;
  read?.finish();
}
async function waitForPhotoRead(job) {
  while (app.busy === job && photoRead) await photoRead.ready;
  return app.busy === job && app.photo === job.photo;
}
export function registerPhotoInput(el) {
  photoInput = el;
}
export function pickPhoto() {
  photoInput?.click();
}
export function openPhotoKinds(id) {
  if (!id || id !== app.photo?.surfaceId || photoCaptionBusy()) return;
  const card = app.thread.flatMap((t) => t.surfaces || []).find((s) => s.id === id);
  if (!card) return;
  card.open = true;
  app.photo.kindSearch = (app.photo.kindSearch || 0) + 1;
  emit();
}
export async function attachPhoto(file) {
  if (!file) return;
  endPhotoRead();
  let finish;
  const ready = new Promise((resolve) => (finish = resolve));
  const read = { ready, finish };
  photoRead = read;
  app.photoLoading = true;
  app.photoError = '';
  emit();
  try {
    const data = await imageData(file);
    if (photoRead !== read) return;
    if (app.busy?.kind === 'vision') cancelModel();
    app.photo = { data, caption: '', analyzed: false, sent: false, type: null };
  } catch (e) {
    if (photoRead === read) app.photoError = e.message;
  } finally {
    if (photoRead === read) {
      endPhotoRead();
      emit();
    }
  }
}
export function removePhoto() {
  endPhotoRead();
  app.photoError = '';
  if (app.photo && !app.photo.sent) app.photo = null;
  emit();
}
export function setVisionDevice(device) {
  app.ai.device = device === 'wasm' ? 'wasm' : 'webgpu';
  try {
    localStorage.setItem(VISION_KEY, app.ai.device);
  } catch {}
  emit();
}
function makePhotoDraft(photo, type) {
  const before =
    app.draft && app.draft.id === photo.draftId && app.draft.type === type
      ? app.draft
      : makeItem(type);
  const next = structuredClone(before);
  next.name = TYPES[type].name;
  for (let i = 0; i < 3; i++)
    if (!String(next.sources[i]).startsWith('사용자')) next.sources[i] = '사진 유형 기본값';
  app.draft = ops.sanitizeItem(next);
  app.queue = [];
  photo.draftId = app.draft.id;
  app.target = { type: 'draft' };
  app.selected = null;
}
export function photoCaptionBusy() {
  return app.busy?.kind === 'model' && !!app.busy.photoDraftId;
}
async function applyPhotoCaption(photo, turn) {
  if (!photo.captionPending || photo !== app.photo || photo.roomId !== app.state.roomId) return;
  photo.captionPending = false;
  turn.photoIntro = turn.text;
  const caption = photoCaption(requestedText(photo.caption, app.state), app.draft?.type);
  if (!caption) return;
  await respondToText(caption, turn, photo.history || historyForModel());
}
export async function analyzePhoto() {
  const photo = app.photo;
  if (!photo || !photo.sent || app.busy || app.photoLoading) return;
  photo.roomId ||= app.state.roomId;
  const base = consultationBase(),
    target = JSON.stringify(app.target);
  const job = { kind: 'vision', photo };
  app.busy = job;
  setLaneDownload(
    'vision',
    {
      task: 'vision',
      phase: 'init',
      name: 'SigLIP base',
      cached: true,
      at: Date.now(),
    },
    true,
  );
  app.view.downloadOpen = false;
  app.ai.vision = 'loading';
  app.ai.visionLabel = '사진 판별 모델 준비 중';
  app.ai.visionProgress = 0;
  app.ai.visionError = '';
  photo.error = '';
  visionFiles.clear();
  emit();
  try {
    const raw = await runAI('classify', { image: photo.data, device: app.ai.device });
    // 새 첨부를 읽는 중이면 교체가 끝나거나 취소될 때까지 기존 판별을 화면에 반영하지 않는다.
    if (!(await waitForPhotoRead(job))) return;
    const candidates = photoCandidates(raw?.scores);
    app.ai.vision = 'ready';
    finishDownload('vision');
    photo.analyzed = true;
    photo.device = raw?.device;
    photo.candidates = candidates;
    const top = candidates[0];
    const clear = requestedText(photo.caption || '', app.state);
    const described = [
      ...new Set(
        furnitureMentions(clear)
          .filter((m) => !m.ref)
          .map((m) => m.type),
      ),
    ];
    const conflict = !!top && described.length === 1 && described[0] !== top.type;
    const sure = !!top && top.p >= PHOTO_CONFIDENT && !conflict;
    const sameRoom = photo.roomId === app.state.roomId;
    const unchanged =
      sameRoom && base === consultationBase() && target === JSON.stringify(app.target);
    const chosen = photo.chosenType && TYPES[photo.chosenType].name;
    const keepDraft = unchanged && chosen && app.draft?.id === photo.draftId;
    const usePrediction = sure && unchanged && !chosen;
    const pct = (c) => `${Math.round(c.p * 100)}%`;
    photo.type = sure ? top.type : null;
    if (usePrediction) makePhotoDraft(photo, top.type);
    const names = candidates.map((c) => TYPES[c.type].name);
    const choices = [
      ...new Set([...(conflict ? [top.type, described[0]] : []), ...candidates.map((c) => c.type)]),
    ].slice(0, 3);
    const place = { label: '방에 놓기', action: 'place', primary: true };
    const choicesWithActions = choices.map((type, i) => ({
      label: `${josa(TYPES[type].name, '으로/로')} 잡기`,
      action: 'draft',
      arg: type,
      photoId: photo.surfaceId,
      primary: !keepDraft && i === 0,
    }));
    if (keepDraft) choicesWithActions.unshift(place);
    const predicted = top
      ? `사진의 첫 후보는 ${josa(names[0], '이에요/예요')}.`
      : '사진에서 가구 종류를 읽지 못했어요.';
    const turn = push({
      role: 'assistant',
      engine: 'siglip',
      photoId: photo.surfaceId,
      text: !sameRoom
        ? '사진 판별 중 공간이 바뀌어 초안을 만들지 않았어요. 사진을 보낸 공간으로 돌아온 뒤 종류를 골라 주세요.'
        : !unchanged
          ? '사진 판별 중 직접 바꾼 배치를 유지했어요. 사진의 후보를 고르면 새 초안을 만들고 함께 보낸 설명을 반영해요.'
          : chosen
            ? `${predicted} ${keepDraft ? `직접 고른 ${chosen} 초안은 그대로 뒀어요.` : `직접 고른 종류는 ${josa(chosen, '이에요/예요')}.`}`
            : conflict
              ? `사진은 ${TYPES[top.type].name}, 설명은 ${TYPES[described[0]].name}을 가리켜요. 어느 쪽인지 골라 주세요. 치수와 색은 고른 가구에 반영할게요.`
              : sure
                ? `사진은 ${josa(names[0], '으로/로')} 보여요. 사진만으로는 치수를 잴 수 없어요.`
                : top
                  ? `사진만으로는 종류를 확신하기 어려워요. 가까운 후보는 ${josa(names.join(', '), '이에요/예요')}. 맞는 것을 고르면 함께 보낸 설명도 반영해요.`
                  : '사진에서 가구 종류를 읽지 못했어요. 아래에서 종류를 골라 주세요. 함께 보낸 설명은 보관하고 있어요.',
      photoScores: candidates.map((c) => `${TYPES[c.type].name} ${pct(c)}`).join(', ') || undefined,
      surfaces:
        usePrediction || keepDraft
          ? [{ kind: 'furniture-size', target: { type: 'draft', id: app.draft.id } }]
          : [],
      receipt: usePrediction
        ? [{ label: '사진 판별', to: names[0], tag: `SigLIP ${pct(top)}` }]
        : [],
      suggestions: usePrediction
        ? [
            place,
            ...candidates.slice(1).map((c) => ({
              label: `${josa(TYPES[c.type].name, '이었/였')}나요?`,
              action: 'draft',
              arg: c.type,
              photoId: photo.surfaceId,
            })),
          ]
        : choicesWithActions,
    });
    app.busy = null;
    if (usePrediction) await applyPhotoCaption(photo, turn);
  } catch (e) {
    if (!(await waitForPhotoRead(job))) return;
    app.ai.vision = 'error';
    app.ai.visionError = explainLoadError(e.message);
    photo.error = app.ai.visionError;
    failDownload('vision', app.ai.visionError);
    toast(`사진 판별: ${app.ai.visionError}`);
  } finally {
    if (app.busy === job) app.busy = null;
    persist();
    emit();
  }
}

// ---------- 상담 모델 ----------
// 기본은 켜짐이다. 사용자가 끄면 이 기기에 기억하고, ?model=off는 이번 방문에만 끈다(테스트·데이터 절약).
// 휴대 기기에서는 모델이 보관돼 있지 않으면 받기 전에 먼저 묻는다. '나중에'를 고르면 그것도 기억한다.
const MODEL_PREF = 'room-ggu-model';
const MODEL_CHOICE = 'room-ggu-model-choice';
function offReason() {
  try {
    if (new URLSearchParams(location.search).get('model') === 'off') return 'url';
  } catch {}
  try {
    const pref = localStorage.getItem(MODEL_PREF);
    if (pref === 'off') return 'user';
    if (pref === 'later') return 'later';
  } catch {}
  if (globalThis.navigator?.connection?.saveData) return 'save-data';
  if (globalThis.navigator?.deviceMemory && navigator.deviceMemory < 4) return 'memory';
  return '';
}
// 이 기기의 GPU가 모델을 돌릴 수 있는지, 어떤 가중치를 쓰는지. 한 번 확인한 결과를 다시 쓴다.
let gpuInfo = null;
async function gpu() {
  if (gpuInfo) return gpuInfo;
  let adapter = null;
  try {
    adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
  } catch {}
  const info = { ok: !!adapter, f16: !!adapter?.features?.has?.('shader-f16') };
  if (info.ok) gpuInfo = info;
  return info;
}
// 지금 고른 상담 모델로 이 기기가 실제로 받을 파일과 아직 받지 않은 양.
// total: 모델 전체 크기(MB). mb: 지금 받아야 할 양. partial: 받다 만 것이 있어 일부만 받으면 된다.
async function textTarget() {
  const choice = textModel(app.ai.choice),
    g = await gpu(),
    id = g.f16 ? choice.f16 : choice.f32,
    total = downloadSize(id) || choice.downloadMB,
    state = g.ok ? await modelMissing(id) : { cached: false, missingMB: null },
    partial = !state.cached && state.missingMB !== null && state.missingMB < total * 0.95;
  return {
    ok: g.ok,
    id,
    name: modelName(id),
    total,
    cached: state.cached,
    partial,
    mb: partial ? Math.max(1, state.missingMB) : total,
  };
}
// 캐시 확인이 늦게 끝나도 마지막 선택이나 '나중에'를 덮지 않는다.
let modelIntent = 0;
export async function bootModel() {
  const intent = ++modelIntent;
  const why = offReason();
  if (why) {
    app.ai.text = 'off';
    app.ai.why = why;
    emit();
    return;
  }
  const support = await gpu();
  if (intent !== modelIntent) return;
  if (!support.ok) {
    app.ai.text = 'unsupported';
    app.ai.error = 'WebGPU를 쓸 수 없는 브라우저예요.';
    emit();
    return;
  }
  if (handheld()) {
    const target = await textTarget();
    if (intent !== modelIntent) return;
    if (target.ok && !target.cached) {
      app.ai.text = 'off';
      app.ai.why = 'ask';
      showModelAsk(target);
      return;
    }
  }
  loadText({ auto: true });
}
// 모델을 받을지 묻는 팝업. 누르기 전에는 아무것도 받지 않는다.
function showModelAsk(target) {
  app.view.modelAsk = {
    name: target.name,
    mb: target.mb,
    total: target.total,
    partial: target.partial,
  };
  emit();
}
export function acceptModel() {
  if (!app.view.modelAsk || app.view.modelAsk.checking) return;
  app.view.asked = app.view.modelAsk;
  app.view.modelAsk = null;
  setModelOn(true, { confirmed: 'asked' });
}
export function declineModel() {
  if (!app.view.modelAsk) return;
  modelIntent++;
  app.view.modelAsk = null;
  try {
    localStorage.setItem(MODEL_PREF, 'later');
  } catch {}
  app.ai.text = 'off';
  app.ai.why = 'later';
  toast('모델 없이 시작해요. 대화 위쪽 ‘모델 받기’로 언제든 받을 수 있어요.');
  emit();
}
export async function loadText({ auto = false, fresh = false } = {}) {
  if (app.ai.text === 'loading' || app.ai.text === 'ready') return;
  const choice = textModel(app.ai.choice);
  const version = app.modelSeq;
  app.ai.text = 'loading';
  app.ai.why = '';
  app.ai.label = '상담 모델 준비 중';
  app.ai.progress = 0;
  app.ai.error = '';
  // 위쪽 아일랜드에 준비 중임을 알린다. 보관해 둔 모델이면 접힌 채 잠깐 보이고, 새로 받으면 펼쳐진다.
  setLaneDownload('text', {
    task: 'text',
    phase: 'init',
    name: choice.name,
    cached: true,
    at: Date.now(),
  });
  if (app.ai.download?.task === 'text') app.view.downloadOpen = false;
  if (fresh) {
    setLaneDownload('text', {
      task: 'text',
      phase: 'connect',
      name: app.view.asked?.name || choice.name,
      mb: 0,
      totalMB: app.view.asked?.total || choice.downloadMB,
      progress: 0,
      at: Date.now(),
    });
    if (app.ai.download?.task === 'text') {
      app.view.downloadOpen = true;
      app.view.downloadAuto = true;
    }
  }
  emit();
  try {
    const model = await runAI('load-text', { choice: choice.key });
    if (app.ai.text !== 'loading' || version !== app.modelSeq || choice.key !== app.ai.choice)
      return;
    app.ai.text = 'ready';
    app.ai.model = model;
    finishDownload('text', modelName(model));
  } catch (e) {
    if (app.ai.text !== 'loading' || version !== app.modelSeq || choice.key !== app.ai.choice)
      return;
    // 브라우저나 GPU가 아예 지원하지 않을 때만 '쓸 수 없음'으로 둔다. 그 밖의 실패는 다시 시도할 수 있다.
    app.ai.text = /WebGPU를 지원하지|GPU를 찾지 못했|shader-f16/.test(e.message)
      ? 'unsupported'
      : 'error';
    app.ai.error = explainLoadError(e.message);
    failDownload('text', app.ai.error);
  } finally {
    emit();
  }
}
export function setModelOn(on, { confirmed = false } = {}) {
  const intent = ++modelIntent;
  // 휴대 기기에서 켤 때는 받을 것이 남아 있으면 먼저 묻는다. 팝업에서 받겠다고 한 뒤에는 바로 진행한다.
  if (on && !confirmed && handheld()) {
    if (app.view.modelAsk) {
      app.view.modelAsk = { ...app.view.modelAsk, checking: true };
      emit();
    }
    textTarget().then((target) => {
      if (intent !== modelIntent) return;
      if (target.ok && !target.cached) showModelAsk(target);
      else setModelOn(true, { confirmed: true });
    });
    return;
  }
  app.view.modelAsk = null;
  try {
    if (on) localStorage.removeItem(MODEL_PREF);
    else localStorage.setItem(MODEL_PREF, 'off');
  } catch {}
  if (on) {
    app.ai.why = '';
    loadText({ fresh: confirmed === 'asked' });
    return;
  }
  unloadAI();
  app.ai.why = 'user';
  emit();
}
// 상담 모델을 바꾼다. 고른 모델을 기억하고, 켜져 있으면 내린 뒤 새 모델을 준비한다.
export function setModelChoice(key) {
  const next = textModel(key).key;
  if (next === app.ai.choice && (app.ai.text === 'ready' || app.ai.text === 'loading')) return;
  app.ai.choice = next;
  try {
    localStorage.setItem(MODEL_CHOICE, next);
    localStorage.removeItem(MODEL_PREF);
  } catch {}
  if (pending) interruptModel();
  app.modelSeq++;
  stopAI('상담 모델을 바꿔요.', 'text');
  if (app.busy?.kind === 'model') app.busy = null;
  setLaneDownload('text', null);
  app.ai = {
    ...app.ai,
    text: 'off',
    model: null,
    progress: 0,
    label: '',
    why: '',
  };
  setModelOn(true);
}
export function unloadAI() {
  if (pending) interruptModel();
  app.modelSeq++;
  stopAI('모델을 껐어요.', 'text');
  if (app.busy?.kind === 'model') app.busy = null;
  setLaneDownload('text', null);
  app.ai = {
    ...app.ai,
    text: 'off',
    model: null,
    progress: 0,
    label: '',
  };
  toast('모델을 껐어요. 규칙으로 계속 답해요.');
}

// ---------- 내려받기 안내 ----------
// 모델 파일을 실제로 내려받는 동안에는 다이얼로그로 알린다. 이미 보관한 모델을 불러올 때는 띄우지 않는다.
const visionFiles = new Map();
function laneDownload(task) {
  return app.ai.downloads[task] || (app.ai.download?.task === task ? app.ai.download : null);
}
function setLaneDownload(task, download, focus = false) {
  app.ai.downloads[task] = download;
  if (focus || !app.ai.download || app.ai.download.task === task) {
    const before = app.ai.download;
    app.ai.download = download || app.ai.downloads[task === 'text' ? 'vision' : 'text'];
    if (before?.task !== app.ai.download?.task && app.ai.download?.phase === 'error')
      app.view.downloadOpen = true;
  }
}
function trackDownload(task, patch) {
  const now = laneDownload(task);
  const fresh =
    !now || now.phase === 'done' || (['connect', 'fetch'].includes(patch.phase) && now.cached);
  const before = fresh ? {} : now;
  const moved = fresh || patch.phase !== before.phase || (patch.mb || 0) > (before.mb || 0);
  setLaneDownload(task, { ...before, task, ...patch, at: moved ? Date.now() : before.at });
  if (fresh && ['connect', 'fetch'].includes(patch.phase) && app.ai.download?.task === task) {
    app.view.downloadOpen = true;
    app.view.downloadAuto = true;
  }
}
const downloadFailures = { text: 0, vision: 0 };
const RETRY_WAIT = [0, 3000, 6000, 12000];
function finishDownload(task, name) {
  downloadFailures[task] = 0;
  const before = laneDownload(task);
  if (!before) return;
  const done = { ...before, phase: 'done', progress: 1, name: name || before.name };
  setLaneDownload(task, done);
  setTimeout(
    () => {
      if (laneDownload(task) === done) {
        setLaneDownload(task, null);
        emit();
      }
    },
    app.view.downloadOpen ? 4200 : 2400,
  );
}
function failDownload(task, message) {
  const before = laneDownload(task);
  if (!before) return;
  const attempts = ++downloadFailures[task];
  setLaneDownload(task, {
    ...before,
    phase: 'error',
    error: message,
    attempts,
    retryAt: Date.now() + RETRY_WAIT[Math.min(attempts, RETRY_WAIT.length) - 1],
  });
  if (app.ai.download?.task === task) app.view.downloadOpen = true;
}
export function setDownloadOpen(open) {
  app.view.downloadOpen = open;
  app.view.downloadAuto = false;
  emit();
}
export function closeDownload() {
  if (app.ai.download?.phase === 'error') downloadFailures[app.ai.download.task] = 0;
  if (app.ai.download) setLaneDownload(app.ai.download.task, null);
  emit();
}
export function cancelDownload() {
  const task = app.ai.download?.task;
  if (task) downloadFailures[task] = 0;
  if (task) setLaneDownload(task, null);
  if (task === 'vision') cancelModel();
  else setModelOn(false);
}
export function retryDownload() {
  const task = app.ai.download?.task;
  if (Date.now() < (app.ai.download?.retryAt || 0)) return;
  if (task) setLaneDownload(task, null);
  if (task === 'vision') analyzePhoto();
  else setModelOn(true, { confirmed: true });
}

let lastProgressEmit = 0;
onAIStatus((data) => {
  // 준비하다 실패하면 Worker가 정리하면서 먼저 '내렸다'고 알린다. 그때 꺼짐으로 바꾸면 뒤따르는
  // 실패 이유를 놓치고 내려받기 안내가 멈춘 채 남으므로, 준비 중일 때는 loadText가 결과를 정하게 둔다.
  if (data.event === 'unloaded' && data.task === 'text' && app.ai.text !== 'loading') {
    app.ai.text = 'off';
    app.ai.model = null;
  }
  if (data.event === 'unloaded' && data.task === 'vision') app.ai.vision = 'off';
  if (data.event === 'reset') {
    // 실행 중 실패는 해당 요청의 catch가 오류 안내를 마무리한다. 먼저 off로 바꾸면
    // loadText가 취소로 오인해 실패 이유와 다시 시도를 놓친다.
    if ((!data.task || data.task === 'text') && (!data.failed || app.ai.text !== 'loading')) {
      app.ai.text = data.failed ? 'error' : 'off';
      app.ai.model = null;
      if (data.failed) app.ai.error = explainLoadError(data.error);
    }
    if ((!data.task || data.task === 'vision') && (!data.failed || app.ai.vision !== 'loading')) {
      app.ai.vision = data.failed ? 'error' : 'off';
      if (data.failed) app.ai.visionError = explainLoadError(data.error);
    }
  }
  if (data.event === 'progress') {
    let label = data.text || '모델 준비 중';
    if (data.task === 'text') {
      const step = data.phase ? data : parseProgress(label);
      label =
        step.phase === 'connect'
          ? '상담 모델 파일에 연결하는 중'
          : step.phase === 'fetch'
            ? '상담 모델 내려받는 중'
            : step.phase === 'cache'
              ? '보관해 둔 상담 모델을 불러오는 중'
              : '이 기기에 맞게 상담 모델을 준비하는 중';
      if (step.phase === 'connect') {
        trackDownload('text', { phase: 'connect', name: modelName(data.model), cached: false });
      } else if (step.phase === 'fetch') {
        // 직접 받는 경로는 전송 중인 바이트를 쓰고, 로더 문장만 있을 때는 비율로 어림한다.
        const part = Number.isFinite(data.progress) ? data.progress : step.percent / 100,
          total = data.totalMB || downloadSize(data.model) || textModel(app.ai.choice).downloadMB;
        trackDownload('text', {
          phase: 'fetch',
          name: data.model ? modelName(data.model) : textModel(app.ai.choice).name,
          mb: Number.isFinite(data.mb) ? data.mb : Math.round(part * total),
          totalMB: total,
          progress: part,
        });
      } else if (
        // 다 받은 뒤 오는 준비 단계에서만 '준비 중'으로 넘긴다. 로더의 시작 문장은 받기 전에도 오므로 무시한다.
        step.phase !== 'start' &&
        laneDownload('text')?.phase === 'fetch' &&
        laneDownload('text').progress > 0.9
      )
        trackDownload('text', { phase: 'init', progress: 1 });
    } else {
      // 사진 판별 모델은 파일마다 진행률이 따로 온다. 큰 파일을 실제로 받을 때만 알린다.
      if (data.file && Number.isFinite(data.total))
        visionFiles.set(data.file, { loaded: data.loaded || 0, total: data.total });
      const total = [...visionFiles.values()].reduce((n, f) => n + f.total, 0),
        loaded = [...visionFiles.values()].reduce((n, f) => n + f.loaded, 0);
      label = data.status === 'progress' ? '사진 판별 모델 내려받는 중' : '사진 판별 모델 준비 중';
      if (data.status === 'progress' && total > 20e6 && loaded < total)
        trackDownload('vision', {
          phase: 'fetch',
          name: 'SigLIP base',
          mb: Math.round(loaded / 1048576),
          totalMB: Math.round(total / 1048576),
          progress: loaded / total,
        });
      else if (laneDownload('vision') && total && loaded >= total)
        trackDownload('vision', { phase: 'init', progress: 1 });
    }
    if (data.task === 'vision') {
      app.ai.visionLabel = label;
      if (Number.isFinite(data.progress))
        app.ai.visionProgress = Math.min(1, Math.max(0, data.progress));
    } else {
      app.ai.label = label;
      if (Number.isFinite(data.progress)) app.ai.progress = Math.min(1, Math.max(0, data.progress));
    }
  }
  const now = performance.now();
  if (data.event !== 'progress' || now - lastProgressEmit > 120) {
    lastProgressEmit = now;
    emit();
  }
});

// ---------- 도면 콜백 ----------
export const sceneCallbacks = {
  pickAvatar: () => pickAvatar(),
  pickDoor: (ids) => pickDoor(ids),
  moveDoor: (ids, center) => {
    if (sceneBefore) setDoor(ids[0], ids[1], { center }, { live: true, gesture: true });
  },
  moveSpace: (id, x, z) => {
    if (sceneBefore) moveSpace(id, x, z, { live: true, gesture: true });
  },
  // 아바타는 방 안팎 어디로든 끌 수 있다. 벽에 걸치는 자리는 가까운 쪽으로 붙는다.
  moveAvatar: (x, z) => {
    if (!sceneBefore) return;
    const at = standAt(app.state.room, app.state.avatar.height, x, z, app.state.avatar);
    ops.setAvatar(app.state, { x: at.x, z: at.z });
    emit();
  },
  select: (id) => select(id),
  start: () => {
    if (sceneBefore) return;
    finishWindowGesture(true);
    if (liveEdit) liveEdit.before = null;
    sceneBefore = structuredClone(movableState(app.state));
  },
  move: (id, x, z, snap = app.state.snap) => {
    if (!sceneBefore) return;
    const index = app.state.items.findIndex((item) => item.id === id);
    if (index < 0) return;
    if (snap) {
      x = Math.round(x * 20) / 20;
      z = Math.round(z * 20) / 20;
    }
    const next = { ...app.state.items[index], x, z };
    ops.updateItem(app.state, id, next);
    app.scenes.house?.draw();
    const placed = app.state.items[index];
    app.scenes.three?.moveObject(id, placed.x, placed.z);
    app.rev++;
    for (const fn of subs) fn('move');
  },
  commit: finishSceneGesture,
};

export function warnings() {
  return layoutWarnings(app.state);
}
