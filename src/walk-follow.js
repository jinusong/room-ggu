import * as T from 'three';
import { walkingFigure } from './avatar-three.js';
import { disposeGroup } from './furniture.js';

// 좁은 방에서도 같은 거리에서 발밑을 본다. 뒤쪽 벽과 높은 가구만 잘라 보여 주고
// 실제 벽, 문, 가구 및 걷기 충돌 판정은 두 시점이 공유한다.
export class WalkFollow {
  constructor(scene, heightCm) {
    this.scene = scene;
    this.h = heightCm / 100;
    this.tilt = 0.54;
    this.back = new T.Plane();
    this.wallCut = [this.back, new T.Plane(new T.Vector3(0, -1, 0), 0.16)];
    this.itemCut = [this.back, new T.Plane(new T.Vector3(0, -1, 0), this.h * 0.48)];
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.previous = scene.renderer.localClippingEnabled;
    scene.renderer.localClippingEnabled = true;
    this.cutaway(true);
  }
  cutaway(on) {
    const cut = (group, planes) =>
      group.traverse((node) => {
        if (node.userData.ceiling) node.visible = !on;
        if (!node.material) return;
        for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
          mat.clippingPlanes = on ? planes : null;
          mat.clipIntersection = on;
        }
      });
    cut(this.scene.room, this.wallCut);
    cut(this.scene.objects, this.itemCut);
  }
  look(dy) {
    this.tilt = Math.max(0.42, Math.min(1.28, this.tilt + dy));
  }
  apply({ pos, yaw, seat, eye, body: shape }) {
    const profileKey = `${this.h}:${shape.width}:${shape.depth}`;
    if (!this.figure || this.seat !== seat || this.profileKey !== profileKey) {
      this.clear();
      this.seat = seat;
      this.profileKey = profileKey;
      this.figure = walkingFigure(this.h, seat?.s, {
        shoulderCm: shape.width,
        depthCm: shape.depth,
      });
      this.scene.scene.add(this.figure.body);
    }
    const { body } = this.figure;
    const at = seat?.s.seat ? seat.s : pos;
    body.position.set(at.x, 0, at.z);
    body.rotation.y = (seat?.view.yaw ?? shape.yaw) + Math.PI;
    const sx = Math.sin(yaw),
      sz = Math.cos(yaw);
    const radius = Math.max(1.8, this.h * 1.6);
    const offset = radius * Math.cos(this.tilt);
    const camera = this.scene.camera;
    camera.position.set(
      pos.x + sx * offset,
      eye * 0.68 + radius * Math.sin(this.tilt),
      pos.z + sz * offset,
    );
    camera.rotation.set(-this.tilt, yaw, 0, 'YXZ');
    this.back.normal.set(-sx, 0, -sz);
    this.back.constant = pos.x * sx + pos.z * sz + 0.1;
  }
  move(dx, dz, yaw) {
    const distance = this.reduced.matches ? 0 : Math.hypot(dx, dz);
    if (!distance && !this.moving) return false;
    this.moving = distance > 0;
    const x = Math.sin(yaw),
      z = Math.cos(yaw);
    this.figure.stride(
      distance,
      (-dx * x - dz * z) / (distance || 1),
      (dz * x - dx * z) / (distance || 1),
    );
    return true;
  }
  clear() {
    if (!this.figure) return;
    const { body } = this.figure;
    this.scene.scene.remove(body);
    disposeGroup(body);
    this.figure = null;
    this.moving = false;
  }
  dispose() {
    this.clear();
    this.cutaway(false);
    this.scene.renderer.localClippingEnabled = this.previous;
  }
}
