// 1인칭 걷기: RoomScene의 카메라를 사람 눈 위치로 옮기고 키보드·마우스로 걷고 둘러본다.
// 부딪힘과 앉을 자리 계산은 app/walk.js가 맡는다. 화면 안내는 onStatus로 store에 알린다.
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
const LOOK = 0.0025; // 마우스 1px당 회전(rad)
const TURN = 1.8; // 방향키 회전 속도(rad/s)
const PITCH = 1.35;

export class WalkMode {
  constructor(scene, { heightCm, onStatus, onExit }) {
    this.scene = scene;
    this.heightCm = heightCm;
    this.onStatus = onStatus;
    this.onExit = onExit;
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
        this.dragging = { x: e.clientX, y: e.clientY };
      }
    };
    this.pointerdown = (e) => {
      if (e.button !== 0) return;
      e.stopImmediatePropagation();
      // 포인터 잠금을 쓸 수 있으면 잠그고 못 쓰면 끌어서 둘러본다.
      if (el.requestPointerLock && !this.noLock) {
        const p = el.requestPointerLock();
        p?.catch?.(() => (this.noLock = true));
      }
      this.dragging = { x: e.clientX, y: e.clientY };
    };
    this.pointerup = () => (this.dragging = null);
    this.lockchange = () => this.status();
    window.addEventListener('keydown', this.keydown, true);
    window.addEventListener('keyup', this.keyup, true);
    window.addEventListener('blur', this.blur);
    window.addEventListener('pointermove', this.mousemove);
    window.addEventListener('pointerup', this.pointerup);
    el.addEventListener('pointerdown', this.pointerdown, true);
    document.addEventListener('pointerlockchange', this.lockchange);
    this.apply();
    // 첫 안내는 생성이 끝난 뒤 보낸다. 안내가 store를 거쳐 장면 동기화를 다시 부르기 때문이다.
    queueMicrotask(() => this.status());
  }
  // 가구·문이 바뀌면 부딪힘 정보를 다시 만든다.
  refresh() {
    this.world = walkWorld(this.scene.state);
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
      this.onExit?.();
      return;
    }
    if (e.code === 'KeyE' && down && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      this.toggleSit();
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
    this.scene.dirty = true;
  }
  toggleSit() {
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
  }
  get room() {
    return roomAt(this.world, this.pos.x, this.pos.z)?.roomId || null;
  }
  status(note = null) {
    const r = roomAt(this.world, this.pos.x, this.pos.z);
    clearTimeout(this.noteTimer);
    // 안내 문구는 잠깐 보여 주고 지운다.
    if (note) this.noteTimer = setTimeout(() => this.status(), 3200);
    this.onStatus?.({
      pose: this.seat ? 'sitting' : 'standing',
      seat: this.seat ? this.seat.s.name : null,
      eye: Math.round(this.eye * 100),
      stand: Math.round(eyeHeight(this.heightCm) * 100),
      room: r?.name || null,
      locked: document.pointerLockElement === this.el,
      note,
    });
  }
  dispose() {
    clearTimeout(this.noteTimer);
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
