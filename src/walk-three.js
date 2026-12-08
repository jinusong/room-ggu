// 1인칭 걷기: RoomScene의 카메라를 사람 눈 위치로 옮기고 키보드·마우스로 걷고 둘러본다.
// 부딪힘과 앉을 자리 계산은 app/walk.js가 맡는다. 화면 안내는 onStatus로 store에 알린다.
// 1인칭 편집: 조준점으로 가구를 집어 옮기고 돌리고 내려놓는다. 놓을 수 있는지는 store가 2D와 같은 기준으로 본다.
import * as T from 'three';
import { furniture, disposeGroup } from './furniture.js';
import { footprint } from './data.js';
import { pickById } from './app/start-plans.js';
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
const EDIT = { KeyF: 'act', KeyR: 'rotate', Delete: 'remove', Backspace: 'remove' };
// 1~6으로 바로 들고 시작하는 가구. 시작 창의 기본 가구와 같은 크기다.
export const HOTBAR = ['bed-single', 'desk', 'chair', 'wardrobe', 'sofa', 'rug'];
const OK = '#2f8f5b',
  BAD = '#c8463a';
const PLAYER_REASON = '내가 서 있는 자리예요. 조금 물러나서 놓아 주세요.';
const LOOK = 0.0025; // 마우스 1px당 회전(rad)
const TURN = 1.8; // 방향키 회전 속도(rad/s)
const PITCH = 1.35;

export class WalkMode {
  constructor(scene, { heightCm, onStatus, onExit, onCheck, onPlace, onRemove }) {
    this.scene = scene;
    this.heightCm = heightCm;
    this.onStatus = onStatus;
    this.onExit = onExit;
    this.onCheck = onCheck;
    this.onPlace = onPlace;
    this.onRemove = onRemove;
    this.world = walkWorld(scene.state);
    const s = startSpot(this.world);
    this.pos = { x: s.x, z: s.z };
    this.yaw = s.yaw;
    this.pitch = -0.05;
    this.eye = eyeHeight(heightCm);
    this.seat = null;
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
    this.blur = () => this.held.clear();
    this.mousemove = (e) => {
      if (document.pointerLockElement === el) this.look(e.movementX, e.movementY);
      else if (this.dragging) {
        this.look(e.clientX - this.dragging.x, e.clientY - this.dragging.y);
        this.dragging.x = e.clientX;
        this.dragging.y = e.clientY;
      }
    };
    // 마우스가 잠겨 있으면 누르기가 곧 집기·놓기다. 잠기기 전 첫 누르기는 잠그기만 한다.
    // 잠글 수 없는 브라우저에서는 끌지 않고 짧게 누른 것을 집기·놓기로 본다.
    this.pointerdown = (e) => {
      if (e.button !== 0) return;
      e.stopImmediatePropagation();
      if (document.pointerLockElement === el) {
        this.act();
        return;
      }
      // 포인터 잠금을 쓸 수 있으면 잠그고 못 쓰면 끌어서 둘러본다.
      if (el.requestPointerLock && !this.noLock) {
        const p = el.requestPointerLock();
        p?.catch?.(() => (this.noLock = true));
      }
      this.dragging = {
        x: e.clientX,
        y: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        t: performance.now(),
      };
    };
    this.pointerup = (e) => {
      const d = this.dragging;
      this.dragging = null;
      if (
        d &&
        this.noLock &&
        Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5 &&
        performance.now() - d.t < 500
      )
        this.act();
    };
    this.lockchange = () => {
      // 잠긴 채 Esc를 누르면 브라우저가 잠금만 풀고 키를 넘기지 않는다. 들고 있던 가구도 원래대로 둔다.
      if (document.pointerLockElement !== el && this.hold) this.cancel();
      this.status();
    };
    window.addEventListener('keydown', this.keydown, true);
    window.addEventListener('keyup', this.keyup, true);
    window.addEventListener('blur', this.blur);
    window.addEventListener('pointermove', this.mousemove);
    window.addEventListener('pointerup', this.pointerup);
    el.addEventListener('pointerdown', this.pointerdown, true);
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
    this.track();
  }
  key(e, down) {
    // 입력칸·대화창에서 친 글자는 걷기 조작으로 쓰지 않는다.
    if (e.target?.closest?.('input,textarea,select,[contenteditable="true"],[role="dialog"]'))
      return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Escape' && down) {
      if (document.pointerLockElement === this.el) return; // 브라우저가 잠금을 먼저 푼다
      e.preventDefault();
      e.stopPropagation();
      if (this.hold) this.cancel();
      else this.onExit?.();
      return;
    }
    if (e.code === 'KeyE' && down && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      this.toggleSit();
      return;
    }
    const edit = EDIT[e.code];
    const slot = /^Digit[1-6]$/.test(e.code) ? Number(e.code.slice(5)) - 1 : -1;
    if (edit || slot >= 0) {
      e.preventDefault();
      e.stopPropagation();
      if (!down || e.repeat) return;
      if (slot >= 0) this.startNew(slot);
      else this[edit]();
      return;
    }
    if (e.key === 'Shift') this.run = down;
    const k = KEYS[e.code];
    if (!k) return;
    e.preventDefault();
    e.stopPropagation();
    if (down && this.seat && 'fblr'.includes(k) && !e.repeat)
      this.status('E를 눌러 일어서면 걸을 수 있어요.');
    if (down) this.held.add(k);
    else this.held.delete(k);
  }
  look(dx, dy) {
    this.yaw -= dx * LOOK;
    this.pitch = Math.max(-PITCH, Math.min(PITCH, this.pitch - dy * LOOK));
    this.apply();
  }
  toggleSit() {
    if (this.hold) {
      this.status('들고 있는 가구를 놓거나 Esc로 원래대로 둔 뒤 앉을 수 있어요.');
      return;
    }
    if (this.seat) {
      const at = standUp(this.world, this.seat.view, this.seat.before);
      this.pos = at;
      this.eye = eyeHeight(this.heightCm);
      this.seat = null;
    } else {
      const s = seatAhead(this.world, this.pos, this.yaw);
      if (!s) {
        this.status('앞에 앉을 의자·소파·침대가 없어요. 가까이 가서 바라본 뒤 E를 누르세요.');
        return;
      }
      const view = sitView(s, this.heightCm, this.pos);
      this.seat = { s, view, before: { ...this.pos } };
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
    this.status('일어선 뒤 옮길 수 있어요. E를 누르세요.');
    return false;
  }
  act() {
    if (!this.editable()) return;
    if (this.hold) this.drop();
    else if (this.aim) this.pickUp(this.aim);
    else this.status('옮길 가구를 조준점 가운데에 두고 누르세요. 1~6으로 새 가구를 들 수 있어요.');
  }
  pickUp(rec) {
    this.hold = { id: rec.id, from: rec.roomId, item: rec.item, angle: rec.item.angle || 0 };
    this.setHidden(rec.id, true);
    this.buildGhost();
    this.status(null);
  }
  startNew(slot) {
    if (!this.editable()) return;
    const pick = pickById(HOTBAR[slot]);
    if (!pick) return;
    if (this.hold) this.cancel(true);
    this.hold = {
      id: null,
      pick,
      item: {
        id: 'walk-ghost',
        type: pick.type,
        name: pick.name,
        dims: pick.dims,
        color: '#b29a80',
      },
      angle: 0,
    };
    this.buildGhost();
    this.status(null);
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
      this.status('뺄 가구를 조준점 가운데에 두고 Delete를 누르세요.');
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
    this.aim = h || this.seat ? null : aimAt(this.world, o, d).item;
    if (h) this.target(h);
    this.status(undefined, true);
  }
  target(h) {
    const spot = holdSpot(this.world, this.pos, this.eye, this.yaw, this.pitch),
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
        coversPlayer(this.pos, {
          x0: wx - f.w / 2,
          x1: wx + f.w / 2,
          z0: wz - f.d / 2,
          z1: wz + f.d / 2,
        })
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
    if (!this.held.size) return false;
    if (this.held.has('tl')) this.yaw += TURN * dt;
    if (this.held.has('tr')) this.yaw -= TURN * dt;
    if (!this.seat) {
      const f = (this.held.has('f') ? 1 : 0) - (this.held.has('b') ? 1 : 0),
        s = (this.held.has('r') ? 1 : 0) - (this.held.has('l') ? 1 : 0);
      if (f || s) {
        const len = Math.hypot(f, s),
          v = (this.run ? SPEED.run : SPEED.walk) * dt,
          fx = -Math.sin(this.yaw),
          fz = -Math.cos(this.yaw);
        // 오른쪽 = 앞 방향을 시계로 90°
        const dx = ((fx * f + -fz * s) / len) * v,
          dz = ((fz * f + fx * s) / len) * v;
        const before = this.room;
        this.pos = stepWalk(this.world, this.pos, dx, dz);
        if (roomAt(this.world, this.pos.x, this.pos.z)?.roomId !== before) this.status();
      }
    }
    this.apply();
    return true;
  }
  apply() {
    const cam = this.scene.camera;
    cam.position.set(this.pos.x, this.eye, this.pos.z);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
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
      pose: this.seat ? 'sitting' : 'standing',
      seat: this.seat ? this.seat.s.name : null,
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
    this.el.removeEventListener('pointerdown', this.pointerdown, true);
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
