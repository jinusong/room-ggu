import * as T from 'three';
import { avatarLayout, LIMBS, BODY, bodyMeasurements, standing, sitting } from './avatar.js';

// 건축 모형에 세우는 축척 인형처럼 단순한 관절 모형. 관절 좌표는 avatar.js가 정한다.
const UP = new T.Vector3(0, 1, 0);
export function avatarModel(state) {
  return figure(avatarLayout(state));
}

function figure(a, pivots) {
  const group = new T.Group();
  if (!a) return group;
  const mat = new T.MeshStandardMaterial({ color: '#667669', roughness: 0.85 });
  let parent = group;
  const add = (mesh) => {
    mesh.castShadow = !pivots;
    parent.add(mesh);
    return mesh;
  };
  const ball = (p, x, y = x, z = x) => {
    const mesh = add(new T.Mesh(new T.SphereGeometry(1, 18, 12), mat));
    mesh.scale.set(x, y, z);
    mesh.position.fromArray(p);
    return mesh;
  };
  const bone = (from, to, r1, r2 = r1, flat = 1) => {
    const start = new T.Vector3(...from),
      delta = new T.Vector3(...to).sub(start),
      mesh = add(new T.Mesh(new T.CylinderGeometry(r2, r1, delta.length(), 16), mat));
    mesh.position.copy(start).addScaledVector(delta, 0.5);
    if (flat === 1) mesh.quaternion.setFromUnitVectors(UP, delta.normalize());
    else {
      // 몸통은 좌우로 넓고 앞뒤로 얇다. 척추는 항상 몸의 y–z 평면 안에 있다.
      mesh.scale.z = flat;
      mesh.rotation.x = Math.atan2(delta.z, delta.y);
    }
    return mesh;
  };
  const j = a.joints,
    h = a.h,
    B = BODY,
    profile = a.body || bodyMeasurements(h * 100),
    across = profile.width / (h * 100 * 0.344),
    thickness = profile.depth / (h * 100 * B.torsoDepth * 2);
  const head = ball(j.head, h * B.headRadius * 0.88, h * B.headRadius, h * B.headRadius * 0.95);
  // 키와 머리 크기는 지키고, 팔을 포함한 좌우 폭을 통행 판정의 폭에 맞춘다.
  head.scale.x /= across;
  bone(j.shoulder, j.head, h * 0.028);
  bone(j.hip, j.shoulder, h * 0.1, h * 0.135, 0.56 * thickness);
  const hips = ball(j.hip, h * 0.108, h * 0.07, h * 0.068 * thickness);
  const chest = ball(j.shoulder, h * 0.135, h * 0.05, h * 0.075 * thickness);
  hips.rotation.x = chest.rotation.x = Math.atan2(
    j.shoulder[2] - j.hip[2],
    j.shoulder[1] - j.hip[1],
  );
  const links = {};
  for (const [from, to] of LIMBS) {
    if (pivots) {
      // 피벗의 원점은 관절이다. 모형을 다시 만들지 않고 걷는 거리만큼 팔다리를 움직인다.
      const pivot = new T.Group();
      pivot.position.fromArray(j[from]);
      (links[from] || group).add(pivot);
      pivots[from] = pivot;
      parent = new T.Group();
      parent.position.copy(pivot.position).negate();
      pivot.add(parent);
      links[to] = parent;
    }
    const leg = from.includes('Hip') || from.includes('Knee');
    const r1 =
      h * (from.includes('Hip') ? 0.042 : leg ? 0.034 : from.includes('Shoulder') ? 0.027 : 0.022);
    bone(j[from], j[to], r1, r1 * 0.82);
    ball(j[from], r1);
    if (!leg && to.includes('Hand')) ball(j[to], h * 0.024);
  }
  for (const side of ['left', 'right']) {
    if (pivots) parent = links[side + 'Foot'];
    const foot = j[side + 'Foot'];
    ball(foot, h * 0.03);
    bone(foot, j[side + 'Toe'], h * 0.03, h * 0.022);
    ball(j[side + 'Toe'], h * 0.022);
  }
  // 방 밖에서는 모형 옆에 세워 둔 축척 인형처럼 방바닥과 같은 높이의 받침 위에 선다.
  if (a.outside) {
    const base = new T.Mesh(
      new T.CylinderGeometry(h * 0.2, h * 0.2, 0.08, 40),
      new T.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.95 }),
    );
    base.position.y = -0.04;
    base.castShadow = base.receiveShadow = true;
    group.add(base);
  }
  group.position.set(a.x, 0, a.z);
  group.rotation.y = (a.angle * Math.PI) / 180;
  group.scale.x = across;
  group.userData.avatar = true;
  return group;
}

// 걷는 사람도 저장한 키·체형을 쓴다. 침대에서는 다가온 쪽 가장자리에 앉는다.
export function walkingFigure(h, seat, avatar) {
  const surface = seat && (seat.seat || { y: seat.bed.y, back: null, front: 0.22 });
  const joints = surface ? sitting(h, surface).joints : standing(h);
  const pivots = {};
  const profile = bodyMeasurements(h * 100, avatar);
  const body = figure({ joints, h, body: profile, x: 0, z: 0, angle: 0 }, pivots);
  if (!seat) {
    const footprint = new T.Mesh(
      new T.CircleGeometry(1, 48),
      new T.MeshBasicMaterial({
        color: '#2a2824',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    footprint.rotation.x = -Math.PI / 2;
    footprint.position.y = 0.006;
    footprint.scale.set(h * 0.172, profile.depth / 200, 1);
    body.add(footprint);
  }
  let phase = 0;
  function stride(distance, forward, across) {
    if (seat) return;
    phase += (distance * Math.PI) / (h * 0.39);
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? 1 : -1;
      const swing = distance ? Math.sin(phase) * sign : 0;
      const bend = distance ? Math.max(0, Math.cos(phase) * sign) * 0.48 : 0;
      pivots[side + 'Hip'].rotation.set(
        -0.36 * swing * forward - bend / 2,
        0,
        0.14 * swing * across,
      );
      pivots[side + 'Knee'].rotation.x = bend;
      pivots[side + 'Shoulder'].rotation.x = 0.26 * swing * forward;
      pivots[side + 'Elbow'].rotation.x = distance ? -0.18 : 0;
    }
  }
  return { body, stride };
}
