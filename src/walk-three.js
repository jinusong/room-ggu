// 1인칭 걷기: RoomScene의 카메라를 사람 눈 위치로 옮기고 키보드·마우스로 걷고 둘러본다.
// 부딪힘과 앉을 자리 계산은 app/walk.js가 맡는다. 화면 안내는 onStatus로 store에 알린다.
// 1인칭 편집: 조준점으로 가구를 집어 옮기고 돌리고 내려놓는다. 놓을 수 있는지는 store가 2D와 같은 기준으로 본다.
// 새 가구는 아래 칸(1~9)이나 가구 찾기(B)에서 고르고 store가 holdPick으로 넘긴다. C는 바라본 가구 하나 더 들기다.
import * as T from 'three';
import { recordWalk, PAN_SECONDS } from './walk-film.js';
import { WalkFollow } from './walk-follow.js';
import { isComposingKey } from './ui-input.js';
import { walkBody, turnBody, gapStart } from './app/walk-body.js';
import { furniture, disposeGroup } from './furniture.js';
import { footprint } from './data.js';
import { copyPick, SLOT_COUNT } from './app/walk-picks.js';
import {
  SPEED,
  eyeHeight,
  walkWorld,
  stepWalk,
  startSpot,
  seatAhead,
  sitView,
  standUp,
  roomAt,
  rayDir,
  aimAt,
  holdSpot,
  coversPlayer,
  snap,
} from './app/walk.js';

const KEYS = {
  KeyW: 'f',
  ArrowUp: 'f',
  KeyS: 'b',
  ArrowDown: 'b',
  KeyA: 'l',
  KeyD: 'r',
  ArrowLeft: 'tl',
  ArrowRight: 'tr',
};
const EDIT = {
  KeyF: 'act',
  KeyR: 'rotate',
  KeyC: 'copy',
  KeyB: 'find',
  KeyT: 'paint',
  Delete: 'remove',
  Backspace: 'remove',
};
const SLOT_KEY = new RegExp(`^Digit[1-${SLOT_COUNT}]$`);
const OK = '#2f8f5b',
  BAD = '#c8463a';
const PLAYER_REASON = '내가 서 있는 자리예요. 조금 물러나서 놓아 주세요.';
const LOOK = 0.0025; // 마우스 1px당 회전(rad)
const TURN = 1.8; // 방향키 회전 속도(rad/s)
const PITCH = 1.35;

export class WalkMode {
  constructor(
    scene,
    { heightCm, onStatus, onFilm, onExit, onCheck, onPlace, onRemove, onSlot, onFind, onPaint },
  ) {
    this.scene = scene;
    this.onSlot = onSlot;
    this.onFind = onFind;
    this.onPaint = onPaint;
    this.heightCm = heightCm;
    this.onStatus = onStatus;
    this.onExit = onExit;
    this.onFilm = onFilm;
    this.film = null;
    this.onCheck = onCheck;
    this.onPlace = onPlace;
    this.onRemove = onRemove;
    this.world = walkWorld(scene.state);
    const initialBody = walkBody(heightCm, 0, scene.state.avatar);
    const s = startSpot(this.world, { radius: Math.max(initialBody.rx, initialBody.rz) });
    this.pos = { x: s.x, z: s.z };
    this.yaw = s.yaw;
    this.sideways = false;
    this.body = walkBody(heightCm, this.yaw, scene.state.avatar);
    this.gap = gapStart(this.world, heightCm, scene.state.avatar);
    this.pitch = -0.05;
    this.eye = eyeHeight(heightCm);
    this.seat = null;
    this.follow = null;
    this.held = new Set();
    this.run = false;
    this.last = performance.now();
    this.aim = null;
    this.hold = null;
    this.note = null;
    this.ghost = new T.Group();
    scene.scene.add(this.ghost);
    const cam = scene.camera;
    this.saved = {
      fov: cam.fov,
      near: cam.near,
      position: cam.position.clone(),
      quaternion: cam.quaternion.clone(),
    };
    cam.fov = 70;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
    scene.controls.enabled = false;
    const el = scene.renderer.domElement;
    this.el = el;
    this.keydown = (e) => this.key(e, true);
    this.keyup = (e) => this.key(e, false);
    this.blur = () => this.releaseInputs();
    this.mousemove = (e) => {
      if (document.pointerLockElement === el) this.look(e.movementX, e.movementY);
      else if (this.dragging && e.pointerId === this.dragging.pointerId) {
        if (
          !this.dragging.moved &&
          Math.hypot(e.clientX - this.dragging.sx, e.clientY - this.dragging.sy) < 5
        )
          return;
        this.dragging.moved = true;
        this.look(e.clientX - this.dragging.x, e.clientY - this.dragging.y);
        this.dragging.x = e.clientX;
        this.dragging.y = e.clientY;
      }
    };
    // 끌어 둘러본 뒤에도 바로 화면 단추를 쓸 수 있도록 잠금은 사용자가 선택한다.
    this.pointerdown = (e) => {
      if (this.paused || this.film?.auto) return;
      // 가운데 단추는 바라본 가구 하나 더 들기(C와 같다).
      if (e.button === 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!this.follow && !this.film) this.copy();
        return;
      }
      if (e.button !== 0) return;
      e.stopImmediatePropagation();
      if (document.pointerLockElement === el) {
        if (!this.follow && !this.film) this.act();
        return;
      }
      el.focus({ preventScroll: true });
      el.setPointerCapture?.(e.pointerId);
      this.dragging = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        t: performance.now(),
      };
    };
    this.pointerup = (e) => {
      const d = this.dragging;
      if (!d || d.pointerId !== e.pointerId) return;
      this.dragging = null;
      if (
        e.type === 'pointerup' &&
        !d.moved &&
        !this.film &&
        !this.follow &&
        (this.aim || this.hold) &&
        Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5 &&
        performance.now() - d.t < 500
      )
        this.act();
    };
    this.lockchange = () => {
      // 잠긴 채 Esc를 누르면 브라우저가 잠금만 풀고 키를 넘기지 않는다. 들고 있던 가구도 원래대로 둔다.
      // 안내를 지우지 않고 잠김 표시만 고친다(예전에는 원래대로 두었다는 안내가 바로 지워졌다).
      if (document.pointerLockElement !== el && this.hold) this.cancel();
      else this.status(undefined, true);
    };
    window.addEventListener('keydown', this.keydown, true);
    window.addEventListener('keyup', this.keyup, true);
    window.addEventListener('blur', this.blur);
    window.addEventListener('pointermove', this.mousemove);
    window.addEventListener('pointerup', this.pointerup);
    window.addEventListener('pointercancel', this.pointerup);
    el.addEventListener('pointerdown', this.pointerdown, true);
    // 가운데 단추로 누를 때 브라우저의 자동 스크롤이 뜨지 않게 한다.
    this.middle = (e) => e.button === 1 && e.preventDefault();
    el.addEventListener('mousedown', this.middle);
    document.addEventListener('pointerlockchange', this.lockchange);
    this.apply();
    // 첫 안내는 생성이 끝난 뒤 보낸다. 안내가 store를 거쳐 장면 동기화를 다시 부르기 때문이다.
    queueMicrotask(() => {
      this.ready = true;
      this.status();
    });
  }
  // 가구·문이 바뀌면 부딪힘 정보를 다시 만든다.
  refresh() {
    this.world = walkWorld(this.scene.state);
    this.heightCm = this.scene.state.avatar?.height || this.heightCm;
    this.body = walkBody(this.heightCm, this.body.yaw, this.scene.state.avatar);
    if (this.follow) this.follow.h = this.heightCm / 100;
    if (this.seat) {
      const view = sitView(this.seat.s, this.heightCm, this.seat.before);
      this.seat.view = view;
      this.seat.body = walkBody(this.heightCm, this.seat.body.yaw, this.scene.state.avatar);
      this.pos = { x: view.x, z: view.z };
      this.eye = view.eye;
    } else this.eye = eyeHeight(this.heightCm);
    this.gap = gapStart(this.world, this.heightCm, this.scene.state.avatar, this.gapTarget);
    if (!this.gap && this.gapTarget) {
      this.gapTarget = null;
      this.gap = gapStart(this.world, this.heightCm, this.scene.state.avatar);
    }
    this.lastKey = null;
    const h = this.hold;
    if (h?.id && !this.world.items.some((i) => i.id === h.id)) {
      // 실행 취소 등으로 들고 있던 가구가 사라졌다.
      this.hold = null;
      this.clearGhost();
      this.status('배치가 바뀌어 들고 있던 가구를 내려놓았어요.');
    } else if (h?.id) {
      // 장면이 가구를 다시 만든 뒤에 원래 자리의 모형을 다시 숨긴다.
      queueMicrotask(() => this.hold?.id && this.setHidden(this.hold.id, true));
    }
    this.apply();
  }
  releaseInputs() {
    this.held.clear();
    this.stuck = false;
    this.run = false;
    this.dragging = null;
  }
  lockMouse() {
    if (!this.el.requestPointerLock)
      return this.status('마우스를 잠글 수 없어요. 화면을 끌어 둘러보세요.');
    this.el
      .requestPointerLock()
      ?.catch?.(() => this.status('잠금이 해제됐어요. 화면을 끌어 둘러보세요.'));
  }
  key(e, down) {
    // 단추나 입력칸으로 초점이 옮겨진 뒤 키를 놓아도 멈춘다.
    if (!down) {
      this.held.delete(KEYS[e.code]);
      if (e.key === 'Shift') this.run = false;
    }
    // 입력칸·대화창에서 친 글자는 걷기 조작으로 쓰지 않는다.
    if (
      e.target?.closest?.('input,textarea,select,[contenteditable="true"],dialog,[role="dialog"]')
    )
      return;
    if (e.metaKey || e.ctrlKey || e.altKey || this.paused || isComposingKey(e)) return;
    if (e.code === 'KeyM') {
      e.preventDefault();
      e.stopPropagation();
      if (down && !e.repeat) this.toggleFilm();
      return;
    }
    if (e.code === 'Escape' && down) {
      if (document.pointerLockElement === this.el) return; // 브라우저가 잠금을 먼저 푼다
      e.preventDefault();
      e.stopPropagation();
      if (this.film) this.film.stop();
      else if (this.hold) this.cancel();
      else this.onExit?.();
      return;
    }
    if (this.film?.auto) return;
    if (['KeyV', 'KeyQ', 'KeyG'].includes(e.code)) {
      e.preventDefault();
      e.stopPropagation();
      if (down && !e.repeat) {
        if (e.code === 'KeyV') this.toggleView();
        else if (e.code === 'KeyQ') this.toggleSide();
        else this.tryGap();
      }
      return;
    }
    if (e.code === 'KeyE' && down && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      this.toggleSit();
      return;
    }
    const edit = EDIT[e.code];
    const slot = SLOT_KEY.test(e.code) ? Number(e.code.slice(5)) - 1 : -1;
    if (edit || slot >= 0) {
      e.preventDefault();
      e.stopPropagation();
      if (!down || e.repeat || this.film) return;
      if (this.follow) {
        this.status('가구 편집은 1인칭으로 바꾼 뒤에 해 주세요.');
        return;
      }
      if (slot >= 0) this.onSlot?.(slot);
      else this[edit]();
      return;
    }
    if (e.key === 'Shift') this.run = down;
    const k = KEYS[e.code];
    if (!k) return;
    e.preventDefault();
    e.stopPropagation();
    if (down && this.seat && 'fblr'.includes(k) && !e.repeat)
      this.status('E로 일어나면 다시 걸을 수 있어요.');
    if (down) {
      if (!this.seat && 'fblr'.includes(k)) this.hasWalked = true;
      this.held.add(k);
    }
  }
  toggleFilm(auto = false) {
    if (this.film) return this.film.stop();
    if (this.paused) return;
    if (this.hold) {
      this.status('가구를 내려놓은 뒤 녹화를 시작해 주세요.');
      return;
    }
    try {
      this.filmSeconds = 0;
      this.film = recordWalk(this.el, auto, (result) => {
        this.film = null;
        if (this.onStatus) {
          if (auto) this.apply();
          this.status();
        }
        this.onFilm?.(result);
      });
      if (auto) this.releaseInputs();
      this.status();
    } catch (e) {
      this.status(e.message);
    }
  }
  look(dx, dy) {
    if (this.paused || this.film?.auto) return;
    this.yaw -= dx * LOOK;
    if (this.follow) this.follow.look(dy * LOOK);
    else this.pitch = Math.max(-PITCH, Math.min(PITCH, this.pitch - dy * LOOK));
    this.apply();
  }
  levelView() {
    if (this.paused || this.film?.auto) return;
    this.pitch = -0.05;
    if (this.follow) this.follow.tilt = 0.54;
    this.apply();
    this.status();
  }
  toggleView() {
    if (this.paused) return;
    if (this.hold) {
      this.status('가구를 놓거나 Esc로 취소한 뒤 시점을 바꿔 주세요.');
      return;
    }
    if (this.follow) {
      this.tilt = this.follow.tilt;
      this.follow.dispose();
      this.follow = null;
    } else {
      this.follow = new WalkFollow(this.scene, this.heightCm);
      if (this.tilt != null) this.follow.tilt = this.tilt;
    }
    this.apply();
    this.status();
  }
  turnTo(yaw) {
    return turnBody(this.world, this.pos, this.body, this.heightCm, yaw, this.scene.state.avatar);
  }
  toggleSide() {
    if (this.paused) return;
    if (this.seat || this.hold) {
      this.status(
        this.seat ? '일어선 뒤 몸을 돌려 보세요.' : '가구를 내려놓은 뒤 몸을 돌려 보세요.',
      );
      return;
    }
    const yaw = this.yaw + (this.sideways ? 0 : Math.PI / 2);
    let next = this.turnTo(yaw);
    // 틈 입구에 어깨가 닿아 있으면 반 발 물러서서 돈다. 안쪽에서 돌아설 수는 없다.
    if (!next && !this.sideways) {
      const d = this.body.width / 400;
      const back = stepWalk(
        this.world,
        this.pos,
        Math.sin(this.yaw) * d,
        Math.cos(this.yaw) * d,
        this.body,
      );
      next = turnBody(this.world, back, this.body, this.heightCm, yaw, this.scene.state.avatar);
      if (next) this.pos = back;
    }
    if (!next) {
      this.status('여기서는 몸을 돌릴 수 없어요. 틈을 벗어난 뒤 다시 눌러 보세요.');
      return;
    }
    this.body = next;
    this.sideways = !this.sideways;
    this.stuck = false;
    this.apply();
    this.status();
  }
  tryGap(target = this.gapTarget) {
    if (this.paused || this.seat || this.hold || this.film?.auto) {
      this.status(
        this.seat
          ? '일어선 뒤 틈 앞에 서 보세요.'
          : '열어 둔 도구나 들고 있는 가구를 정리한 뒤 다시 눌러 주세요.',
      );
      return false;
    }
    const gap = gapStart(this.world, this.heightCm, this.scene.state.avatar, target);
    if (!gap) {
      this.status('이 틈 앞에는 몸을 돌려 설 빈자리가 없어요. 다른 통로를 골라 보세요.');
      return false;
    }
    this.gap = gap;
    this.gapTarget = target || null;
    if (!this.follow) this.toggleView();
    this.pos = { ...this.gap.pos };
    this.yaw = this.gap.yaw;
    this.pitch = -0.78;
    this.stuck = false;
    this.sideways = false;
    this.body = walkBody(this.heightCm, this.yaw, this.scene.state.avatar);
    this.releaseInputs();
    this.follow.tilt = 0.98;
    this.apply();
    this.hasWalked = false;
    this.status();
    return true;
  }
  toggleSit() {
    if (this.hold) {
      this.status('들고 있는 가구를 놓거나 취소한 뒤 앉을 수 있어요.');
      return;
    }
    if (this.seat) {
      const { view, before, body, sideways } = this.seat;
      const front = walkBody(this.heightCm, this.yaw, this.scene.state.avatar);
      this.pos = standUp(this.world, view, before, front);
      this.eye = eyeHeight(this.heightCm);
      this.seat = null;
      this.sideways = this.pos === before && sideways;
      this.body = this.pos === before ? body : front;
    } else {
      const s = seatAhead(this.world, this.pos, this.yaw);
      if (!s) {
        this.status('앞에 앉을 의자·소파·침대가 없어요. 조금 더 다가가 보세요.');
        return;
      }
      const view = sitView(s, this.heightCm, this.pos);
      this.seat = { s, view, before: { ...this.pos }, body: this.body, sideways: this.sideways };
      this.pos = { x: view.x, z: view.z };
      this.eye = view.eye;
      this.yaw = view.yaw;
      this.pitch = -0.08;
    }
    this.apply();
    this.status();
  }
  // ---------- 1인칭 편집 ----------
  editable() {
    if (!this.seat) return true;
    this.status('일어선 뒤 옮길 수 있어요.');
    return false;
  }
  act() {
    if (!this.editable()) return;
    if (this.hold) this.drop();
    else if (this.aim) this.pickUp(this.aim);
    else this.status('화면 가운데 점을 옮길 가구에 맞춰 주세요.');
  }
  pickUp(rec) {
    this.hold = { id: rec.id, from: rec.roomId, item: rec.item, angle: rec.item.angle || 0 };
    this.setHidden(rec.id, true);
    this.buildGhost();
    this.status(null);
  }
  // 새 가구를 든다. pick은 아래 칸·가구 찾기·하나 더 들기에서 온다(app/walk-picks.js).
  holdPick(pick, angle = 0) {
    if (!pick || !this.editable()) return;
    if (this.hold) this.cancel(true);
    this.hold = {
      id: null,
      pick,
      item: {
        id: 'walk-ghost',
        type: pick.type,
        name: pick.name,
        dims: pick.dims,
        color: pick.color || '#b29a80',
      },
      angle,
    };
    this.buildGhost();
    this.status(null);
  }
  // 바라본 가구와 같은 종류·크기·색을 하나 더 든다. 방향도 그대로 둔다.
  copy() {
    if (this.hold) {
      this.status('들고 있는 가구를 놓거나 취소한 뒤 하나 더 들 수 있어요.');
      return;
    }
    if (!this.editable()) return;
    if (!this.aim) {
      this.status('가운데 점을 복사할 가구에 맞춰 주세요.');
      return;
    }
    this.holdPick(copyPick(this.aim.item), this.aim.item.angle || 0);
  }
  find() {
    this.onFind?.();
  }
  // 꾸미기: 서 있는 공간의 벽·바닥과 바라본 가구 색을 바꾼다. 앉은 채로도 열어 앉은 눈높이에서 본다.
  paint() {
    if (this.hold) {
      this.status('들고 있는 가구를 놓거나 취소한 뒤 꾸밀 수 있어요.');
      return;
    }
    const r = roomAt(this.world, this.pos.x, this.pos.z),
      a = this.aim;
    this.onPaint?.({
      roomId: r?.roomId || null,
      aim: a ? { id: a.item.id, roomId: a.roomId, name: a.name } : null,
    });
  }
  // 가구 찾기를 여는 동안 멈춘다. 들고 있던 가구는 원래대로 두고 마우스 잠금을 푼다.
  pause() {
    if (this.hold) this.cancel(true);
    this.paused = true;
    // 열 때 마우스가 잠겨 있었으면 고른 뒤 다시 잠근다. 끌어 둘러보던 사람은 그대로 둔다.
    // 이 화면에서 잠그는 것은 걷기 화면뿐이라 무엇이 잠겨 있든 푼다(찾기 창을 마우스로 눌러야 한다).
    this.relock = !!document.pointerLockElement;
    this.releaseInputs();
    if (document.pointerLockElement) document.exitPointerLock?.();
  }
  // lock: 단추를 누른 직후처럼 사용자 동작 안에서 부를 때만 마우스를 다시 잠근다.
  resume({ lock = false } = {}) {
    this.paused = false;
    this.last = performance.now();
    const relock = this.relock;
    this.relock = false;
    if (lock && relock && this.el.requestPointerLock && !this.noLock) {
      const p = this.el.requestPointerLock();
      p?.catch?.(() => (this.noLock = true));
    }
    this.status(undefined, true);
  }
  rotate() {
    if (!this.hold) {
      this.status('R은 가구를 들고 있을 때 돌려요.');
      return;
    }
    this.hold.angle = (this.hold.angle + 90) % 360;
    this.buildGhost();
    this.status(null);
  }
  cancel(quiet = false) {
    if (!this.hold) return;
    if (this.hold.id) this.setHidden(this.hold.id, false);
    this.hold = null;
    this.clearGhost();
    this.lastKey = null;
    this.track();
    if (!quiet) this.status('들고 있던 가구를 원래대로 두었어요.');
  }
  drop() {
    const h = this.hold;
    if (!h?.target || h.check?.status !== 'fits') {
      this.status(h?.check?.reason || '여기에는 놓을 수 없어요.');
      return;
    }
    // 저장하면 장면 동기화가 곧바로 불린다. 그 사이 들고 있는 상태로 보지 않게 먼저 내려놓는다.
    this.hold = null;
    const r = this.onPlace?.({
      id: h.id,
      from: h.from,
      pick: h.pick,
      to: h.target.roomId,
      x: h.target.x,
      z: h.target.z,
      angle: h.angle,
    });
    if (r?.status !== 'fits') {
      this.hold = h;
      this.status(r?.reason || '여기에는 놓을 수 없어요.');
      return;
    }
    if (h.id) this.setHidden(h.id, false);
    this.clearGhost();
    this.lastKey = null;
    this.status(r.message);
  }
  remove() {
    if (this.hold) {
      this.status('들고 있는 가구는 Esc로 원래대로 두세요.');
      return;
    }
    if (!this.editable()) return;
    if (!this.aim) {
      this.status('가운데 점을 뺄 가구에 맞춰 주세요.');
      return;
    }
    const msg = this.onRemove?.(this.aim.roomId, this.aim.id);
    this.aim = null;
    this.status(msg || null);
  }
  setHidden(id, hidden) {
    this.scene.objects.traverse((o) => {
      if (o.userData.id === id) o.visible = !hidden;
    });
    this.scene.dirty = true;
  }
  clearGhost() {
    for (const c of [...this.ghost.children]) {
      this.ghost.remove(c);
      disposeGroup(c);
    }
    this.mark = this.edges = null;
    this.scene.dirty = true;
  }
  // 들고 있는 가구: 반투명 모형, 바닥 자리, 테두리 상자. 놓을 수 있으면 초록, 아니면 붉게 칠한다.
  buildGhost() {
    this.clearGhost();
    const h = this.hold,
      item = { ...h.item, x: 0, z: 0, angle: h.angle },
      f = footprint(item),
      height = Math.max(0.02, item.dims[1] / 100);
    this.ghost.add(furniture(item, { ghost: true }));
    this.mark = new T.MeshBasicMaterial({
      color: OK,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const pad = new T.Mesh(new T.PlaneGeometry(f.w, f.d), this.mark);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.012;
    this.ghost.add(pad);
    this.edges = new T.LineBasicMaterial({ color: OK });
    const box = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry(f.w, height, f.d)),
      this.edges,
    );
    box.position.y = height / 2;
    this.ghost.add(box);
    this.lastKey = null;
    this.track();
  }
  // 조준점이 가리키는 가구와, 들고 있으면 놓을 자리와 놓을 수 있는지를 계산한다.
  track() {
    const o = { x: this.pos.x, y: this.eye, z: this.pos.z },
      d = rayDir(this.yaw, this.pitch),
      h = this.hold;
    this.aim = h || this.seat || this.follow ? null : aimAt(this.world, o, d).item;
    if (h) this.target(h);
    this.status(undefined, true);
  }
  target(h) {
    // 바닥을 보지 않을 때는 가구 크기만큼 떨어진 앞에 보여 준다. 너무 가까우면 눈앞을 가린다.
    const near = 0.9 + Math.max(h.item.dims[0], h.item.dims[2]) / 200,
      spot = holdSpot(this.world, this.pos, this.eye, this.yaw, this.pitch, undefined, near),
      room = roomAt(this.world, spot.x, spot.z),
      lx = room ? snap(spot.x - room.cx) : 0,
      lz = room ? snap(spot.z - room.cz) : 0,
      key = room ? `${room.roomId}|${lx}|${lz}|${h.angle}` : 'out';
    if (key === this.lastKey) return;
    this.lastKey = key;
    if (!room) {
      h.target = null;
      h.check = { status: 'outside', reason: '집 밖에는 놓을 수 없어요.' };
      this.ghost.position.set(spot.x, 0, spot.z);
    } else {
      const check = this.onCheck?.({
        id: h.id,
        from: h.from,
        pick: h.pick,
        to: room.roomId,
        x: lx,
        z: lz,
        angle: h.angle,
      }) || { status: 'fits' };
      // 방 벽 안으로 당겨진 자리에 보여 준다. 놓으면 그 자리에 놓인다.
      const x = check.x ?? lx,
        z = check.z ?? lz,
        wx = room.cx + x,
        wz = room.cz + z,
        f = footprint({ ...h.item, angle: h.angle });
      if (
        check.status === 'fits' &&
        coversPlayer(
          this.pos,
          {
            x0: wx - f.w / 2,
            x1: wx + f.w / 2,
            z0: wz - f.d / 2,
            z1: wz + f.d / 2,
          },
          this.body,
        )
      )
        Object.assign(check, { status: 'player', reason: PLAYER_REASON });
      h.target = { roomId: room.roomId, room: room.name, x, z };
      h.check = check;
      this.ghost.position.set(wx, 0, wz);
    }
    const ok = h.check.status === 'fits';
    this.mark?.color.set(ok ? OK : BAD);
    this.edges?.color.set(ok ? OK : BAD);
    this.scene.dirty = true;
  }
  // 프레임마다 부른다. 움직였으면 true.
  update(now = performance.now()) {
    // 화면이 느리게 그려지는 기기에서도 걷는 속도가 줄지 않게 한 프레임을 0.15초까지 쳐 준다.
    // 한 번에 멀리 가도 stepWalk가 잘게 나눠 벽을 뚫지 않는다.
    const dt = Math.min(0.15, (now - this.last) / 1000);
    this.last = now;
    if (this.film) {
      const seconds = Math.max(0, (now - this.film.started) / 1000);
      if (Math.floor(seconds) !== this.filmSeconds) {
        this.filmSeconds = Math.floor(seconds);
        this.status(undefined, true);
      }
      if (this.film.auto) {
        // 몸과 통과 판정은 그대로 두고 시선만 한 바퀴 돌린다.
        const t = Math.min(1, seconds / PAN_SECONDS);
        const yaw = this.yaw - 2 * Math.PI * t;
        const { pos, seat, eye, body } = this;
        if (this.follow) this.follow.apply({ pos, yaw, seat, eye, body });
        else this.scene.camera.rotation.set(this.pitch, yaw, 0, 'YXZ');
        this.scene.camera.updateMatrixWorld();
        if (t >= 1) this.film.stop();
        return true;
      }
    }
    return this.move(dt, this.held);
  }
  move(dt, keys) {
    if (!keys.size) {
      this.stuck = false;
      return this.follow?.move(0, 0, this.yaw) || false;
    }
    const from = this.pos;
    if (keys.has('tl')) this.yaw += TURN * dt;
    if (keys.has('tr')) this.yaw -= TURN * dt;
    if (!this.seat) {
      const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0),
        s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
      if (f || s) {
        const len = Math.hypot(f, s),
          v = (this.sideways ? SPEED.walk * 0.45 : this.run ? SPEED.run : SPEED.walk) * dt,
          fx = -Math.sin(this.yaw),
          fz = -Math.cos(this.yaw);
        // 오른쪽 = 앞 방향을 시계로 90°
        const dx = ((fx * f + -fz * s) / len) * v,
          dz = ((fz * f + fx * s) / len) * v;
        const before = this.room;
        this.pos = stepWalk(this.world, this.pos, dx, dz, this.body);
        const stuck = Math.hypot(this.pos.x - from.x, this.pos.z - from.z) < 0.00001;
        if (stuck && !this.stuck && !this.hold)
          this.status(
            this.sideways
              ? '옆으로도 막혀요. 뒤로 물러나거나 방향을 바꿔 보세요.'
              : '길이 막혔어요. Q로 몸을 돌려 보세요.',
          );
        this.stuck = stuck;
        if (roomAt(this.world, this.pos.x, this.pos.z)?.roomId !== before) this.status();
      }
    }
    this.follow?.move(this.pos.x - from.x, this.pos.z - from.z, this.body.yaw);
    this.apply();
    return true;
  }
  apply() {
    const cam = this.scene.camera;
    if (!this.seat) {
      const yaw = this.yaw + (this.sideways ? Math.PI / 2 : 0);
      this.body = this.turnTo(yaw) || this.body;
    }
    if (this.follow) this.follow.apply(this);
    else {
      cam.position.set(this.pos.x, this.eye, this.pos.z);
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    }
    cam.updateMatrixWorld();
    this.scene.dirty = true;
    this.track();
  }
  get room() {
    return roomAt(this.world, this.pos.x, this.pos.z)?.roomId || null;
  }
  // 안내를 store에 알린다. note가 undefined이면 지금 안내를 그대로 두고 조준·들고 있는 상태만 갱신한다.
  // 같은 내용이면 다시 보내지 않아 조준이 매 프레임 움직여도 화면을 다시 그리지 않는다.
  status(note = null, keep = false) {
    if (!keep) {
      clearTimeout(this.noteTimer);
      this.note = note || null;
      // 안내 문구는 잠깐 보여 주고 지운다.
      if (note) this.noteTimer = setTimeout(() => this.status(), 3600);
    }
    if (!this.ready) return;
    const r = roomAt(this.world, this.pos.x, this.pos.z),
      h = this.hold,
      a = this.aim;
    const next = {
      film: this.film ? { auto: this.film.auto, seconds: this.filmSeconds } : null,
      third: !!this.follow,
      sideways: this.sideways && !this.seat,
      hasWalked: !!this.hasWalked,
      atGap:
        !!this.gap &&
        !this.hasWalked &&
        this.pos.x === this.gap.pos.x &&
        this.pos.z === this.gap.pos.z &&
        this.yaw === this.gap.yaw,
      height: this.heightCm,
      width: this.body.width,
      depth: this.body.depth,
      gap: this.gap && !this.seat && !this.hold ? { names: this.gap.names, cm: this.gap.cm } : null,
      pose: this.seat ? 'sitting' : 'standing',
      seat: this.seat ? this.seat.s.name : null,
      availableSeat:
        this.seat || this.hold ? null : seatAhead(this.world, this.pos, this.yaw)?.name || null,
      eye: Math.round(this.eye * 100),
      stand: Math.round(eyeHeight(this.heightCm) * 100),
      room: r?.name || null,
      locked: document.pointerLockElement === this.el,
      note: this.note,
      aim: a
        ? {
            name: a.name,
            dims: a.item.dims,
            room:
              a.roomId !== r?.roomId
                ? this.world.rooms.find((x) => x.roomId === a.roomId)?.name || null
                : null,
          }
        : null,
      hold: h
        ? {
            name: h.item.name,
            dims: h.item.dims,
            fresh: !h.id,
            key: h.pick?.key || h.pick?.id || null,
            label: h.pick && !h.pick.copy ? h.pick.label : null,
            copy: !!h.pick?.copy,
            ok: h.check?.status === 'fits',
            reason: h.check?.status === 'fits' ? null : h.check?.reason || null,
            warn: h.check?.status === 'fits' ? h.check?.note || null : null,
            room: h.target?.room || null,
          }
        : null,
    };
    const sig = JSON.stringify(next);
    if (sig === this.sent) return;
    this.sent = sig;
    // 장면 동기화 도중에 불려도 store 갱신은 그 뒤로 미룬다.
    queueMicrotask(() => this.onStatus?.(next));
  }
  dispose() {
    this.film?.stop();
    this.follow?.dispose();
    clearTimeout(this.noteTimer);
    if (this.hold?.id) this.setHidden(this.hold.id, false);
    this.hold = null;
    this.clearGhost();
    this.scene.scene.remove(this.ghost);
    this.onStatus = null;
    window.removeEventListener('keydown', this.keydown, true);
    window.removeEventListener('keyup', this.keyup, true);
    window.removeEventListener('blur', this.blur);
    window.removeEventListener('pointermove', this.mousemove);
    window.removeEventListener('pointerup', this.pointerup);
    window.removeEventListener('pointercancel', this.pointerup);
    this.el.removeEventListener('pointerdown', this.pointerdown, true);
    this.el.removeEventListener('mousedown', this.middle);
    document.removeEventListener('pointerlockchange', this.lockchange);
    if (document.pointerLockElement === this.el) document.exitPointerLock?.();
    const cam = this.scene.camera;
    cam.fov = this.saved.fov;
    cam.near = this.saved.near;
    cam.position.copy(this.saved.position);
    cam.quaternion.copy(this.saved.quaternion);
    cam.updateProjectionMatrix();
    this.scene.controls.enabled = true;
    this.scene.dirty = true;
  }
}
