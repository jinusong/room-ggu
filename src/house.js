import { PlanCanvas, drawAvatar, drawDoor, drawWindow, doorHit, itemPaintOrder } from './plan.js';
import { spaces } from './data.js';
import { floorplanWarnings, normalizeFloorplan, roomBounds } from './floorplan.js';
import { PAPER } from './tape.js';
import { houseLayout } from './house-geometry.js';
import { avatarLayout, avatarSpace, avatarRect, avatarReach } from './avatar.js';

const INK = '#2a2824';
export class HouseScene extends PlanCanvas {
  constructor(host, state, cb) {
    super(host, state);
    this.canvas.setAttribute('aria-label', '집 전체 평면도. 방, 가구와 문을 끌어 옮길 수 있어요.');
    this.spaceAt = (p) =>
      [...spaces(state)].reverse().find((r) => {
        const b = roomBounds(r, state.floorplan.positions[r.roomId]);
        return p.x >= b.left && p.x <= b.right && p.z >= b.top && p.z <= b.bottom;
      });
    this.doorAt = (p, e) =>
      houseLayout(state).openings.find((o) =>
        doorHit(o, p, this.scale, e?.pointerType === 'touch' ? 22 : 14),
      );
    const itemAt = (p, room) => {
      const at = (r) => {
        if (!r) return null;
        const pos = state.floorplan.positions[r.roomId];
        const item = this.hit({ x: p.x - pos.x, z: p.z - pos.z }, { ...state, ...r });
        return item && { item, room: r };
      };
      const home = avatarSpace(state, spaces(state));
      if (home && home.roomId !== room?.roomId) {
        const outside = at(home);
        if (outside?.item.id === 'avatar') return outside;
      }
      return at(room);
    };
    this.down = (e) => {
      if (e.button !== 0 || this.drag) return;
      const p = this.point(e),
        r = this.spaceAt(p),
        hit = itemAt(p, r),
        door = !hit && this.doorAt(p, e);
      if (door) {
        this.drag = {
          pointerId: e.pointerId,
          door,
          grab: (door.vertical ? p.z : p.x) - (door.vertical ? door.z : door.x),
          px: e.clientX,
          py: e.clientY,
          started: false,
        };
        cb.select(null);
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      cb.pickDoor?.(null);
      if (hit) {
        const { item, room } = hit;
        cb.selectSpace(room.roomId);
        if (item.id !== 'avatar') cb.select(item.id);
        const pos = state.floorplan.positions[room.roomId];
        this.drag = {
          pointerId: e.pointerId,
          item: item.id,
          dx: item.x + pos.x - p.x,
          dz: item.z + pos.z - p.z,
          px: e.clientX,
          py: e.clientY,
          fixed: item.fixed,
          started: false,
        };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      cb.select(null);
      if (!r) return;
      const pos = state.floorplan.positions[r.roomId];
      this.drag = {
        pointerId: e.pointerId,
        id: r.roomId,
        dx: pos.x - p.x,
        dz: pos.z - p.z,
        px: e.clientX,
        py: e.clientY,
        started: false,
      };
      cb.selectSpace(r.roomId);
      this.canvas.setPointerCapture(e.pointerId);
    };
    this.move = (e) => {
      if (!this.drag) {
        const at = this.point(e),
          room = this.spaceAt(at),
          item = itemAt(at, room)?.item,
          door = !item && this.doorAt(at, e);
        this.canvas.style.cursor = door
          ? door.vertical
            ? 'ns-resize'
            : 'ew-resize'
          : item?.fixed
            ? 'pointer'
            : item || room
              ? 'grab'
              : '';
        return;
      }
      if (this.drag.pointerId !== e.pointerId) return;
      if (
        this.drag.fixed ||
        (!this.drag.started && Math.hypot(e.clientX - this.drag.px, e.clientY - this.drag.py) < 4)
      )
        return;
      if (!this.drag.started) {
        this.drag.started = true;
        cb.start?.();
      }
      const p = this.point(e);
      if (this.drag.door) {
        const { door, grab } = this.drag;
        cb.moveDoor?.(door.roomIds, (door.vertical ? p.z : p.x) - grab);
        return;
      }
      this.canvas.style.cursor = 'grabbing';
      if (this.drag.item) {
        const { x, z } = state.floorplan.positions[state.roomId];
        const local = [p.x + this.drag.dx - x, p.z + this.drag.dz - z];
        if (this.drag.item === 'avatar') cb.moveAvatar(...local);
        else cb.move(this.drag.item, ...local);
        return;
      }
      cb.moveSpace(this.drag.id, p.x + this.drag.dx, p.z + this.drag.dz);
    };
    this.up = (e) => {
      if (!this.drag || this.drag.pointerId !== e.pointerId) return;
      const { started, door, item } = this.drag;
      const cancelled = e.type !== 'pointerup';
      this.drag = null;
      this.canvas.style.cursor = '';
      if (door && !cancelled) cb.pickDoor?.(door.roomIds);
      if (started) cb.commit(cancelled);
      else if (item === 'avatar' && !cancelled) cb.pickAvatar();
      this.draw();
    };
    this.double = (e) => {
      const p = this.point(e),
        r = this.spaceAt(p);
      if (r && !this.doorAt(p, e) && !itemAt(p, r)) cb.editSpace(r.roomId);
    };
    this.pointerHandlers = [
      ['pointerdown', this.down],
      ['pointermove', this.move],
      ['pointerup', this.up],
      ['pointercancel', this.up],
      ['lostpointercapture', this.up],
      ['dblclick', this.double],
    ];
    for (const [event, fn] of this.pointerHandlers) this.canvas.addEventListener(event, fn);
    this.draw();
  }
  cancelDrag() {
    if (!this.drag) return false;
    const { pointerId } = this.drag;
    this.up({ type: 'pointercancel', pointerId });
    if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    return true;
  }
  draw() {
    const W = this.host.clientWidth,
      H = this.host.clientHeight;
    if (!W || !H) return;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    const width = Math.round(W * ratio),
      height = Math.round(H * ratio);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    if (this.canvas.style.width !== `${W}px`) this.canvas.style.width = `${W}px`;
    if (this.canvas.style.height !== `${H}px`) this.canvas.style.height = `${H}px`;
    const c = this.ctx,
      list = spaces(this.state),
      plan = normalizeFloorplan(this.state.floorplan, list);
    const bounds = list.map((r) => roomBounds(r, plan.positions[r.roomId]));
    // 방 밖에 선 아바타도 화면에 담는다.
    const stand = avatarSpace(this.state, list),
      standAt = stand && plan.positions[stand.roomId],
      body = standAt && avatarRect(avatarLayout({ ...this.state, ...stand }));
    if (body)
      bounds.push({
        left: standAt.x + body.left,
        right: standAt.x + body.right,
        top: standAt.z + body.top,
        bottom: standAt.z + body.bottom,
      });
    // 공간을 붙일 벽을 고르는 동안에는 붙을 자리까지 화면에 담는다. 종류를 바꿔 봐도 축척이 흔들리지 않는다.
    const reserve = this.reserve,
      at = reserve && plan.positions[this.state.roomId];
    if (at) {
      const { w, d } = this.state.room,
        b = roomBounds({ room: this.state.room }, at);
      if (reserve.side === 'right')
        bounds.push({ ...b, left: b.right, right: b.right + reserve.w });
      if (reserve.side === 'left') bounds.push({ ...b, right: b.left, left: b.left - reserve.w });
      if (reserve.side === 'front')
        bounds.push({ ...b, top: b.bottom, bottom: b.bottom + reserve.d });
      if (reserve.side === 'back') bounds.push({ ...b, bottom: b.top, top: b.top - reserve.d });
      // 붙는 공간이 이 방보다 길면 벽을 따라서도 넘친다.
      const last = bounds[bounds.length - 1];
      if (reserve.side === 'right' || reserve.side === 'left')
        last.bottom = Math.max(last.bottom, b.top + Math.max(d, reserve.d));
      else last.right = Math.max(last.right, b.left + Math.max(w, reserve.w));
    }
    const minX = Math.min(...bounds.map((b) => b.left)),
      maxX = Math.max(...bounds.map((b) => b.right));
    const minZ = Math.min(...bounds.map((b) => b.top)),
      maxZ = Math.max(...bounds.map((b) => b.bottom));
    const { left, right, top, bottom } = this.insets,
      pad = W < 600 ? 32 : 64;
    if (!this.drag?.started || !this.scale) {
      this.scale = Math.max(
        0.2,
        Math.min(
          Math.max(60, W - left - right - Math.max(52, pad) * 2) / (maxX - minX),
          Math.max(60, H - top - bottom - pad * 2) / (maxZ - minZ),
        ),
      );
      this.ox = left + (W - left - right) / 2 - ((minX + maxX) / 2) * this.scale;
      this.oy = top + (H - top - bottom) / 2 - ((minZ + maxZ) / 2) * this.scale;
    }
    const scale = this.scale,
      ox = this.ox,
      oy = this.oy;
    c.save();
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    if (this.state.grid) {
      // 방 밖에서도 같은 축척을 읽을 수 있게 바닥의 50cm 격자를 연장한다.
      const spacing = scale / 2;
      if (spacing >= 12) {
        c.beginPath();
        for (let x = ox % spacing; x < W; x += spacing) {
          c.moveTo(x, 0);
          c.lineTo(x, H);
        }
        for (let y = oy % spacing; y < H; y += spacing) {
          c.moveTo(0, y);
          c.lineTo(W, y);
        }
        c.strokeStyle = 'rgba(65, 79, 69, 0.10)';
        c.lineWidth = 0.7;
        c.stroke();
      }
    }
    const conflicts = floorplanWarnings(list, plan),
      layout = houseLayout(this.state),
      wall = Math.max(3, 0.08 * scale);
    // 가구 이름은 넉넉히 확대됐을 때만 적는다. 방 이름표는 화면 위 이름표가 맡는다.
    const names = scale >= 90;
    for (const r of layout.rooms) {
      const p = r.position,
        b = r.bounds;
      const x = ox + b.left * scale,
        y = oy + b.top * scale,
        w = r.room.w * scale,
        d = r.room.d * scale;
      c.fillStyle = r.room.floorColor;
      c.fillRect(x, y, w, d);
      c.fillStyle = 'rgba(255,255,255,0.34)';
      c.fillRect(x, y, w, d);
      if (this.state.grid) {
        c.strokeStyle = 'rgba(42,40,36,0.08)';
        c.lineWidth = 1;
        c.beginPath();
        const step = ['bathroom', 'entry'].includes(r.room.type) ? 0.3 : 0.5;
        for (let n = step; n < r.room.w; n += step) {
          c.moveTo(x + n * scale, y);
          c.lineTo(x + n * scale, y + d);
        }
        for (let n = step; n < r.room.d; n += step) {
          c.moveTo(x, y + n * scale);
          c.lineTo(x + w, y + n * scale);
        }
        c.stroke();
      }
      this.ox = ox + p.x * scale;
      this.oy = oy + p.z * scale;
      const activeRoom = r.roomId === this.state.roomId;
      for (const a of itemPaintOrder(r.items))
        this.item(c, a, {
          named: names,
          selected: activeRoom && a.id === this.selected,
          warn: activeRoom && this.warnings.has(a.id),
        });
      if (activeRoom && this.ghostItem) this.item(c, this.ghostItem, { ghost: true, named: names });
      this.ox = ox;
      this.oy = oy;
    }
    for (const r of layout.rooms) {
      const b = r.bounds;
      c.strokeStyle = conflicts.has(r.roomId) ? '#b03d29' : INK;
      c.lineWidth = wall;
      c.strokeRect(ox + b.left * scale, oy + b.top * scale, r.room.w * scale, r.room.d * scale);
    }
    for (const o of layout.windows) drawWindow(c, o, ox, oy, scale, wall);
    const picked = this.doorSelected;
    // 트인 통로는 벽 자리를 양쪽 방 바닥색으로 칠한다(앞: 왼쪽·위쪽 방).
    const floorOf = (o) => {
      if (!o.open) return o;
      const [a, b] = o.roomIds.map((id) => layout.rooms.find((r) => r.roomId === id));
      if (!a || !b) return o;
      const first = o.vertical ? a.position.x < o.x : a.position.z < o.z;
      return { ...o, fills: (first ? [a, b] : [b, a]).map((r) => r.room.floorColor) };
    };
    for (const o of layout.openings.map(floorOf))
      drawDoor(
        c,
        o,
        ox,
        oy,
        scale,
        wall + 2,
        !!picked && o.roomIds.includes(picked[0]) && o.roomIds.includes(picked[1]),
      );
    // 고른 공간은 벽 안쪽에 줄자 노랑 테두리를 둘러 표시한다.
    const active = layout.rooms.find((r) => r.roomId === this.state.roomId);
    if (active) {
      const b = active.bounds,
        inset = wall / 2 + 2;
      c.strokeStyle = '#d9a21b';
      c.lineWidth = 2.5;
      c.strokeRect(
        ox + b.left * scale + inset,
        oy + b.top * scale + inset,
        Math.max(0, active.room.w * scale - inset * 2),
        Math.max(0, active.room.d * scale - inset * 2),
      );
    }
    const home = avatarSpace(this.state, list);
    if (home) {
      const a = avatarLayout({ ...this.state, ...home }),
        p = plan.positions[home.roomId];
      if (a) drawAvatar(c, a, ox + p.x * scale, oy + p.z * scale, scale);
    }
    // 붙이려는 공간의 자리와 크기를 점선으로 미리 보여 준다.
    const g = this.ghostRoom;
    if (g) {
      const x = ox + (g.x - g.w / 2) * scale,
        y = oy + (g.z - g.d / 2) * scale;
      c.save();
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.fillRect(x, y, g.w * scale, g.d * scale);
      c.setLineDash([6, 5]);
      c.strokeStyle = INK;
      c.lineWidth = 1.5;
      c.strokeRect(x, y, g.w * scale, g.d * scale);
      c.setLineDash([]);
      c.fillStyle = '#545049';
      c.font = '500 12px "JetBrains Mono", ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (g.w * scale > 64 && g.d * scale > 24)
        c.fillText(`${g.w} × ${g.d}m`, x + (g.w * scale) / 2, y + (g.d * scale) / 2);
      c.restore();
    }
    c.restore();
  }
  // 고른 공간의 네 벽 바깥. + 손잡이를 여기에 둔다.
  sideAnchors() {
    const r = spaces(this.state).find((r) => r.roomId === this.state.roomId),
      p = this.state.floorplan.positions[this.state.roomId];
    if (!r || !p || !this.scale) return [];
    const rect = this.canvas.getBoundingClientRect(),
      { w, d } = r.room,
      gap = 22 / this.scale;
    return [
      ['right', w / 2 + gap, 0],
      ['left', -w / 2 - gap, 0],
      ['back', 0, -d / 2 - gap],
      ['front', 0, d / 2 + gap],
    ].map(([side, x, z]) => ({
      side,
      x: rect.left + this.ox + (p.x + x) * this.scale,
      y: rect.top + this.oy + (p.z + z) * this.scale,
      // 벽을 따라가는 화면 방향과 벽 길이. 이름표와 겹치면 이 방향으로 비킨다.
      along: x ? [0, 1] : [1, 0],
      span: (x ? d : w) * this.scale,
      visible: true,
    }));
  }
  // 이름표 자리: 공간의 안쪽 왼쪽 위 모서리.
  tagAnchor(id) {
    const r = spaces(this.state).find((r) => r.roomId === id),
      p = this.state.floorplan.positions[id];
    if (!r || !p || !this.scale) return null;
    const rect = this.canvas.getBoundingClientRect(),
      b = roomBounds(r, p);
    return {
      x: rect.left + this.ox + b.left * this.scale,
      y: rect.top + this.oy + b.top * this.scale,
      width: r.room.w * this.scale,
      corner: true,
      visible: true,
    };
  }
  // 고른 공간의 벽에 난 문들의 화면 자리. + 손잡이가 문을 덮지 않게 비킬 때 쓴다.
  doorSpots() {
    if (!this.scale) return [];
    const rect = this.canvas.getBoundingClientRect();
    return houseLayout(this.state)
      .openings.filter((o) => o.roomIds.includes(this.state.roomId))
      .map((o) => ({
        x: rect.left + this.ox + o.x * this.scale,
        y: rect.top + this.oy + o.z * this.scale,
        half: (o.width / 2) * this.scale,
        vertical: o.vertical,
      }));
  }
  // 고른 문의 막대 자리: 문 가운데.
  doorAnchor(ids) {
    if (!ids || !this.scale) return null;
    const o = houseLayout(this.state).openings.find(
      (o) => o.roomIds.includes(ids[0]) && o.roomIds.includes(ids[1]),
    );
    if (!o) return null;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + this.ox + o.x * this.scale,
      y: rect.top + this.oy + o.z * this.scale,
      half: (o.width / 2) * this.scale,
      vertical: o.vertical,
      visible: true,
    };
  }
  avatarAnchor() {
    const list = spaces(this.state),
      home = avatarSpace(this.state, list);
    if (!home || !this.scale) return null;
    const a = avatarLayout({ ...this.state, ...home }),
      p = this.state.floorplan.positions[home.roomId];
    if (!a || !p) return null;
    // 몸이 차지한 범위의 위쪽 가운데에 붙인다. 방 앞쪽 바깥에 서 있으면 몸 아래에 둬 벽을 가리지 않는다.
    const rect = this.canvas.getBoundingClientRect(),
      b = avatarReach(a),
      rad = (a.angle * Math.PI) / 180,
      zs = [
        [b.minX, b.minZ],
        [b.maxX, b.minZ],
        [b.minX, b.maxZ],
        [b.maxX, b.maxZ],
      ].map(([x, z]) => -x * Math.sin(rad) + z * Math.cos(rad)),
      below = a.outside && a.z > home.room.d / 2;
    return {
      x: rect.left + this.ox + (p.x + a.x) * this.scale,
      y:
        rect.top + this.oy + (p.z + a.z + (below ? Math.max(...zs) : Math.min(...zs))) * this.scale,
      below,
      visible: true,
    };
  }
  anchor(id, opts) {
    const item = super.anchor(id, opts, this.state.floorplan.positions[this.state.roomId]);
    if (item) return item;
    const r = spaces(this.state).find((r) => r.roomId === id),
      p = this.state.floorplan.positions[id];
    if (!r || !p) return null;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + this.ox + p.x * this.scale,
      y: rect.top + this.oy + p.z * this.scale,
      visible: true,
    };
  }
  windowFrames() {
    return super.windowFrames(this.state.floorplan.positions[this.state.roomId]);
  }
  windowPoint(e, wall) {
    return super.windowPoint(e, wall, this.state.floorplan.positions[this.state.roomId]);
  }
  dispose() {
    this.resize.disconnect();
    for (const [event, fn] of this.pointerHandlers) this.canvas.removeEventListener(event, fn);
  }
}
