import { windowModel } from './window-three.js';
import * as T from 'three';
import { houseLayout } from './house-geometry.js';
import { furniture } from './furniture.js';

const material = (color) => new T.MeshStandardMaterial({ color, roughness: 0.85 });
function box(group, w, h, d, x, y, z, mat) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  return m;
}
export function houseStructure(state, { plankTexture, full = false } = {}) {
  const layout = houseLayout(state, { full }),
    root = new T.Group(),
    cap = material('#2a2824'),
    edge = material('#d8d2c5');
  root.userData.house = true;
  for (const r of layout.rooms) {
    const g = new T.Group();
    g.position.set(r.position.x, 0, r.position.z);
    g.userData.roomId = r.roomId;
    let top;
    if (!['bathroom', 'entry'].includes(r.room.type) && plankTexture) {
      const map = plankTexture(r.room.floorColor).clone();
      map.userData.shared = false;
      map.repeat.set(r.room.w / 1.6, r.room.d / 1.6);
      map.needsUpdate = true;
      top = new T.MeshStandardMaterial({ map, roughness: 0.82 });
    } else top = material(r.room.floorColor);
    box(g, r.room.w, 0.08, r.room.d, 0, -0.04, 0, [edge, edge, top, edge, edge, edge]);
    if (state.grid || ['bathroom', 'entry'].includes(r.room.type)) {
      const points = [],
        step = ['bathroom', 'entry'].includes(r.room.type) ? 0.3 : 0.5;
      for (let x = -r.room.w / 2 + step; x < r.room.w / 2; x += step)
        points.push(x, 0.003, -r.room.d / 2, x, 0.003, r.room.d / 2);
      for (let z = -r.room.d / 2 + step; z < r.room.d / 2; z += step)
        points.push(-r.room.w / 2, 0.003, z, r.room.w / 2, 0.003, z);
      g.add(
        new T.LineSegments(
          new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3)),
          new T.LineBasicMaterial({ color: '#727565', transparent: true, opacity: 0.16 }),
        ),
      );
    }
    if (full) {
      // 1인칭에서 올려다볼 때 하늘 대신 천장이 보이게 한다. 햇빛은 막지 않는다.
      const ceil = new T.Mesh(new T.PlaneGeometry(r.room.w, r.room.d), material('#f4f1ea'));
      ceil.rotation.x = Math.PI / 2;
      ceil.position.y = r.room.h;
      ceil.userData.ceiling = true;
      g.add(ceil);
    }
    if (r.roomId === state.roomId && !full) {
      // 고른 공간은 바닥 가장자리에 줄자 노랑 띠를 두른다.
      const mark = new T.MeshBasicMaterial({ color: '#e2ae2a', transparent: true, opacity: 0.95 }),
        t = 0.05,
        iw = r.room.w - 0.12,
        id = r.room.d - 0.12;
      for (const [w, d, x, z] of [
        [iw, t, 0, -id / 2 + t / 2],
        [iw, t, 0, id / 2 - t / 2],
        [t, id - t * 2, -iw / 2 + t / 2, 0],
        [t, id - t * 2, iw / 2 - t / 2, 0],
      ]) {
        const bar = new T.Mesh(new T.BoxGeometry(w, 0.006, d), mark);
        bar.position.set(x, 0.006, z);
        bar.userData.selection = true;
        g.add(bar);
      }
    }
    root.add(g);
  }
  for (const w of layout.walls) {
    const r = layout.rooms.find((r) => r.roomId === w.roomId),
      mat = material(r.room.wallColor),
      len = w.end - w.start;
    const m = box(
      root,
      w.axis === 'x' ? 0.08 : len,
      w.h,
      w.axis === 'x' ? len : 0.08,
      w.axis === 'x' ? w.at : (w.start + w.end) / 2,
      (w.bottom || 0) + w.h / 2,
      w.axis === 'x' ? (w.start + w.end) / 2 : w.at,
      [mat, mat, cap, mat, mat, mat],
    );
    m.userData.roomId = w.roomId;
    m.userData.wall = true;
    m.userData.shared = w.shared;
  }
  for (const o of layout.windows || []) {
    const model = windowModel(o);
    model.userData.roomId = o.roomId;
    root.add(model);
  }
  for (const o of layout.openings) {
    root.add(openingModel(o, { full }));
    // 트인 통로는 문틀도 문 위 벽도 없이 천장까지 연다.
    if (!full || o.open) continue;
    // 문 위 벽(문틀 2.05m부터 천장까지)
    const h = Math.max(
      ...o.roomIds.map((id) => layout.rooms.find((r) => r.roomId === id)?.room.h).filter(Boolean),
    );
    if (h > 2.06) {
      const r = layout.rooms.find((r) => r.roomId === o.roomIds[0]),
        mat = material(r.room.wallColor);
      box(
        root,
        o.vertical ? 0.08 : o.width,
        h - 2.05,
        o.vertical ? o.width : 0.08,
        o.x,
        2.05 + (h - 2.05) / 2,
        o.z,
        mat,
      ).userData.wall = true;
    }
  }
  return root;
}

export function openingModel(o, { full = false } = {}) {
  const edge = material('#d8d2c5');
  const g = new T.Group();
  g.position.set(o.x, 0, o.z);
  if (o.vertical) g.rotation.y = Math.PI / 2;
  g.userData.roomId = o.roomIds[0];
  g.userData.opening = true;
  g.userData.draft = true;
  if (o.open) return g;
  const tall = o.exterior || full,
    height = tall ? 2.05 : 0.85;
  for (const x of [-o.width / 2, o.width / 2]) box(g, 0.045, height, 0.11, x, height / 2, 0, edge);
  if (tall) box(g, o.width + 0.06, 0.045, 0.11, 0, height, 0, edge);
  const door = new T.Group();
  door.position.x = -o.width / 2;
  door.rotation.y = (-o.side * Math.PI) / 2;
  const leafH = tall ? 2 : 0.75;
  box(
    door,
    o.width - 0.06,
    leafH,
    0.025,
    (o.width - 0.06) / 2,
    leafH / 2,
    0,
    material(o.exterior ? '#827c71' : '#c6bca7'),
  );
  g.userData.exteriorDoor = !!o.exterior;
  g.add(door);
  return g;
}
export function houseFurniture(state) {
  const root = new T.Group();
  for (const r of houseLayout(state).rooms) {
    const g = new T.Group();
    g.userData.roomId = r.roomId;
    g.position.set(r.position.x, 0, r.position.z);
    for (const item of r.items) g.add(furniture(item));
    root.add(g);
  }
  return root;
}
