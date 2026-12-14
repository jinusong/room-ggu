import { WindowControls } from './WindowControls.jsx';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TYPES, ROOM_TYPES } from '../catalog.js';
import { layoutWarnings, spaces } from '../data.js';
import { doorLinks as connections, DOOR } from '../floorplan.js';
import { avatarLayout, avatarSpace, poseAccepts, POSES } from '../avatar.js';
import { RoomEditor } from './RoomEditor.jsx';
import { HouseScene } from '../house.js';
import { clearTapes } from '../tape.js';
import * as store from '../app/store.js';
import { app } from '../app/store.js';
import { findFreeSpot, fitStatus } from '../app/ops.js';
import { Icon } from './icons.js';
import { josa } from '../app/text.js';
import { PATCH_NOTES } from '../app/navigation.js';
import { useOutside, useMenu } from './widgets.jsx';
import { FilmReview } from './WalkFilm.jsx';
import { WalkHud } from './WalkHud.jsx';
import './walk.css';
import './stage-controls.css';

// 초안과 규격 미리보기를 방 안의 점선 가구로 계산한다.
export function ghostItem() {
  const s = app.state,
    p = app.view.preview;
  if (p?.target?.type === 'item') {
    const a = store.subject(p.target);
    if (a) {
      const candidate = { ...a, dims: p.dims };
      return { ...candidate, id: 'ghost', fit: fitStatus(s, candidate) };
    }
  }
  const d = app.draft;
  if (!d) return null;
  const cand = {
    ...d,
    id: 'ghost',
    dims: p?.target?.type === 'draft' && store.subject(p.target) === d ? p.dims : d.dims,
  };
  const spot = findFreeSpot(s, cand);
  const g = { ...cand, x: spot.x, z: spot.z, angle: spot.angle };
  return { ...g, fit: spot.free ? 'fits' : fitStatus(s, g) };
}

function syncScene() {
  const scene = app.scenes.house;
  if (!scene) return;
  scene.selected = app.selected;
  scene.warnings = layoutWarnings(app.state).all;
  scene.doorSelected = app.view.door;
  scene.ghostItem = ghostItem();
  scene.ghostRoom = app.view.ghostRoom;
  scene.reserve = store.addReserve();
  scene.draw();
}

// 3D는 켜져 있을 때만 다시 그린다. 집 전체와 방 하나 사이를 오가거나 공간, 가구, 아바타가 바뀐 부분만 새로 만든다.
let last3d = {};
function syncThree(force = false) {
  const sc = app.scenes.three,
    s = app.state;
  if (!sc) return;
  if (!app.view.three) {
    // 2D로 바로 돌아가도 숨은 장면이 걷기 키를 받거나 녹화를 이어 가지 않게 한다.
    if (sc.walkMode) sc.setWalk(null);
    return;
  }
  const scope = app.view.threeRoom ? 'room' : 'house',
    list = spaces(s),
    room = JSON.stringify([
      scope,
      s.roomId,
      list.map((r) => [r.roomId, r.name, r.room]),
      s.floorplan,
      s.dimensions,
    ]),
    items = JSON.stringify(list.map((r) => r.items)),
    warn = layoutWarnings(s),
    warnSig = [...warn.all].join(),
    ghost = scope === 'room' ? ghostItem() : null,
    ghostSig = JSON.stringify(ghost),
    avatar = JSON.stringify(s.avatar);
  const fresh = force || scope !== last3d.scope;
  // 1인칭은 집 전체에서만 걷는다. 켜고 끌 때 장면이 벽을 다시 세운다.
  const walk = !!app.view.walk && scope === 'house';
  if (walk !== !!sc.walkMode)
    sc.setWalk(
      walk
        ? {
            heightCm: app.view.walk.height,
            onStatus: store.walkStatus,
            onFilm: store.reviewFilm,
            onExit: store.stopWalk,
            onCheck: store.walkCheck,
            onPlace: store.walkPlace,
            onRemove: store.walkRemove,
            onSlot: store.walkHotbar,
            onFind: store.openWalkFinder,
            onPaint: store.openWalkPaint,
          }
        : null,
    );
  if (sc.walkMode && (room !== last3d.room || items !== last3d.items || avatar !== last3d.avatar))
    sc.walkMode.refresh();
  if (fresh || room !== last3d.room) sc.renderRoom();
  if (fresh || room !== last3d.room || items !== last3d.items) {
    sc.sync();
    sc.walkMode?.follow?.cutaway(true);
  }
  if (fresh || items !== last3d.items || app.selected !== last3d.sel || warnSig !== last3d.warn)
    sc.decorate(app.selected, warn.all);
  if (fresh || ghostSig !== last3d.ghost || room !== last3d.room) sc.setGhost(ghost);
  if (fresh || room !== last3d.room || items !== last3d.items || avatar !== last3d.avatar)
    sc.setAvatar();
  if (fresh || s.grid !== last3d.grid) sc.setGridVisibility();
  if (fresh || (room !== last3d.room && !sc.userMoved)) sc.home();
  last3d = {
    scope,
    room,
    items,
    warn: warnSig,
    sel: app.selected,
    ghost: ghostSig,
    avatar,
    grid: s.grid,
  };
}
// 3D 장면은 지금 범위를 보고 그린다. 집 전체는 둘러보기, 방 하나는 가구 편집이다.
const threeState = new Proxy(app.state, {
  get: (t, k) => (k === 'scope' ? (app.view.threeRoom ? 'room' : 'house') : t[k]),
});
const activeScene = () => (app.view.three ? app.scenes.three : app.scenes.house);
let lastInsets = null;

const spaceOptions = (list) =>
  list.map((r) => ({
    value: r.roomId,
    label: r.name,
    icon: ROOM_TYPES[r.room.type].icon,
    meta: `${r.room.w} × ${r.room.d}m`,
  }));

// 공간 고르기. 브라우저 기본 목록 대신 더보기 메뉴와 같은 팝업을 쓰고, 방마다 종류 아이콘과 크기를 함께 보여 준다.
function SpacePicker({ label, value, options, onPick }) {
  const currentLabel = useId();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const menuKeys = useMenu(ref, open, setOpen);
  const current = options.find((o) => o.value === value) || options[0];
  return (
    <div class="floorplan-room-picker space-picker" ref={ref} onKeyDown={menuKeys.onKeyDown}>
      <button
        type="button"
        class="space-picker-trigger"
        aria-label={label}
        aria-describedby={currentLabel}
        title={current.label}
        data-value={value}
        {...menuKeys.trigger}
      >
        <Icon name={current.icon} size={16} />
        <span id={currentLabel}>{current.label}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div class="popover space-pop" role="menu" aria-label={label}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemcheckbox"
              aria-checked={o.value === value}
              class="pop-row"
              data-room-option={o.value}
              onClick={(event) => {
                menuKeys.close(event.detail === 0);
                if (o.value !== value) onPick(o.value);
              }}
            >
              <Icon name={o.icon} size={16} />
              <span class="space-option-name">{o.label}</span>
              <small>{o.meta}</small>
              {o.value === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MoreMenu({ mobile }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const ref = useRef(null),
    cancel = useRef(null);
  const menuKeys = useMenu(ref, open, setOpen);
  useEffect(() => {
    if (!open) setAsking(false);
  }, [open]);
  useLayoutEffect(() => {
    if (asking) cancel.current?.focus();
  }, [asking]);
  const run = (fn) => (event) => {
    menuKeys.close(event.detail === 0 || fn === store.shareLayout || fn === store.inspectLayout);
    fn();
  };
  const s = app.state;
  return (
    <div class="more" ref={ref} onKeyDown={menuKeys.onKeyDown}>
      <button class="icon-btn on-stage" aria-label="파일과 설정" {...menuKeys.trigger}>
        <Icon name="ellipsis" />
      </button>
      {open && (
        <div class="popover more-pop" role="menu">
          {mobile && (
            <>
              {[
                ['grid', '격자 표시', 'grid-2x2'],
                ['snap', '5cm 단위로 움직이기', 'magnet'],
              ].map(([key, label, icon]) => (
                <button
                  key={key}
                  role="menuitemcheckbox"
                  aria-checked={s[key]}
                  id={key}
                  class="pop-row"
                  onClick={() => store.toggle(key)}
                >
                  <Icon name={icon} size={16} />
                  <span>{label}</span>
                  {s[key] && <Icon name="check" size={16} />}
                </button>
              ))}
              <hr />
            </>
          )}
          <button role="menuitem" id="export" class="pop-row" onClick={run(store.exportJSON)}>
            <Icon name="download" size={16} />
            <span>배치 파일 저장</span>
            <small>JSON</small>
          </button>
          <button
            role="menuitem"
            id="import"
            class="pop-row"
            onClick={run(() => document.getElementById('layout-file').click())}
          >
            <Icon name="upload" size={16} />
            <span>배치 파일 불러오기</span>
            <small>JSON</small>
          </button>
          <button role="menuitem" id="png" class="pop-row" onClick={run(store.exportPNG)}>
            <Icon name="camera" size={16} />
            <span>지금 화면 이미지로 저장</span>
          </button>
          <button
            role="menuitem"
            class="pop-row"
            aria-haspopup="dialog"
            onClick={run(store.shareLayout)}
          >
            <Icon name="link" size={16} />
            <span>배치 링크 공유</span>
          </button>
          {mobile ? (
            <button
              role="menuitem"
              class="pop-row"
              aria-haspopup="dialog"
              onClick={run(store.inspectLayout)}
            >
              <Icon name="ruler" size={16} /> <span>배치 점검</span>
            </button>
          ) : (
            <button
              role="menuitem"
              class="pop-row"
              aria-haspopup="dialog"
              onClick={run(() => store.startWalk({ record: true }))}
            >
              <Icon name="video" size={16} />
              <span>동선 영상 녹화</span>
            </button>
          )}
          <button
            role="menuitem"
            id="glb"
            class="pop-row"
            onClick={run(store.exportGLB)}
            disabled={app.view.exportingGLB}
          >
            <Icon name="box" size={16} />
            <span>집 전체 3D 모델 저장</span>
            <small>GLB</small>
          </button>
          <hr />
          <button role="menuitem" class="pop-row" onClick={run(() => store.openTool('ai'))}>
            <Icon name="cpu" size={16} />
            <span>이 기기의 AI</span>
          </button>
          <button role="menuitem" class="pop-row" onClick={run(() => store.openStart())}>
            <Icon name="layout-grid" size={16} />
            <span>새 구조로 시작</span>
          </button>
          <button role="menuitem" class="pop-row" onClick={run(() => store.openIntro())}>
            <Icon name="house" size={16} />
            <span>룸꾸 소개</span>
          </button>
          <button role="menuitem" class="pop-row" onClick={() => location.assign(PATCH_NOTES)}>
            <Icon name="library" size={16} />
            <span>룸꾸 패치노트</span>
          </button>
          <hr />
          {/* 지우기 전에 메뉴 안에서 한 번 더 묻는다. 되돌리기 기록도 지우므로 실행 취소로 돌아갈 수 없다. */}
          {asking ? (
            <div class="pop-confirm" role="group" aria-label="새로 시작 확인">
              <p>방, 가구, 대화를 모두 지우고 빈 방 하나로 시작할까요?</p>
              <small>
                비교용 A도 함께 지워요. 되돌릴 수 없으니 필요한 배치는 파일로 저장하세요.
              </small>
              <div class="pop-confirm-actions">
                <button ref={cancel} class="btn small" onClick={() => setAsking(false)}>
                  취소
                </button>
                <button
                  class="btn small danger"
                  data-start-over-confirm
                  onClick={run(store.startOver)}
                >
                  모두 지우기
                </button>
              </div>
            </div>
          ) : (
            <button role="menuitem" id="start-over" class="pop-row" onClick={() => setAsking(true)}>
              <Icon name="rotate-ccw" size={16} />
              <span>새로 시작</span>
            </button>
          )}
          <button role="menuitem" class="pop-row" onClick={run(() => store.openTool('help'))}>
            <Icon name="circle-help" size={16} />
            <span>사용 방법</span>
          </button>
        </div>
      )}
    </div>
  );
}

function ObjectBar({ barRef }) {
  const a = app.state.items.find((x) => x.id === app.selected);
  if (!a) return <div class="object-bar" ref={barRef} hidden />;
  const open = (kind) => store.openTool(kind, { target: { type: 'item', id: a.id } });
  // 앉거나 누울 수 있는 가구는 여기서 바로 아바타를 올려 본다.
  const pose = poseAccepts('lying', a) ? 'lying' : poseAccepts('sitting', a) ? 'sitting' : null,
    layout = avatarLayout(app.state),
    posed = !!pose && layout?.item?.id === a.id,
    poseLabel = pose === 'lying' ? '아바타 눕혀 보기' : '아바타 앉혀 보기';
  return (
    <div
      class="object-bar"
      ref={barRef}
      id="selection-tools"
      role="group"
      aria-label={`${a.name} 도구`}
    >
      <span class="object-name">
        <span class="dot" style={{ background: a.color }} />
        <strong title={a.name}>{a.name}</strong>
        <small class="mono" title="가로 × 깊이 × 높이 (cm)">
          {a.dims[0]} × {a.dims[2]} × {a.dims[1]}cm
        </small>
      </span>
      <button
        class="bar-btn bar-close"
        aria-label="선택 해제"
        title="선택 해제 (Esc)"
        onClick={() => store.select(null)}
      >
        <Icon name="x" />
      </button>
      <div class="object-actions">
        {pose && (
          <button
            class={`bar-btn bar-pose ${posed ? 'is-on' : ''}`}
            id="pose"
            aria-pressed={posed}
            aria-label={posed ? '아바타 일으키기' : poseLabel}
            title={posed ? '아바타 일으키기' : poseLabel}
            onClick={() => store.setPose(posed ? 'standing' : pose, a.id)}
          >
            <Icon name="person-standing" />
            <span>{posed ? '일으키기' : pose === 'lying' ? '눕히기' : '앉히기'}</span>
          </button>
        )}
        <button
          class="bar-btn"
          aria-label="크기 바꾸기"
          title="크기"
          onClick={() => open('furniture-size')}
        >
          <Icon name="ruler" />
          <span>크기</span>
        </button>
        <button
          class="bar-btn"
          aria-label="색 바꾸기"
          title="색"
          onClick={() => open('furniture-color')}
        >
          <Icon name="palette" />
          <span>색</span>
        </button>
        <button
          class="bar-btn"
          id="rotate"
          aria-label="90도 회전"
          title="90° 회전 (R)"
          onClick={() => store.itemAction('rotate')}
        >
          <Icon name="rotate-cw" />
          <span>회전</span>
        </button>
        <button
          class="bar-btn"
          id="duplicate"
          aria-label="가구 복제"
          title="복제"
          onClick={() => store.itemAction('duplicate')}
        >
          <Icon name="copy" />
          <span>복제</span>
        </button>
        <button
          class="bar-btn danger"
          id="delete"
          aria-label="가구 삭제"
          title="삭제 (Delete)"
          onClick={() => store.itemAction('delete')}
        >
          <Icon name="trash-2" />
          <span>삭제</span>
        </button>
      </div>
    </div>
  );
}

// 아바타 이름표. 누르면 자세를 바꾸는 막대로 펼쳐진다. 직접 정한 키는 노란 줄자, 기본 키는 점선이다.
function AvatarTag() {
  const s = app.state,
    a = s.avatar,
    home = avatarSpace(s, spaces(s)),
    layout = home && avatarLayout({ ...s, ...home });
  // 아바타가 올라간 가구를 고른 동안에는 가구 도구 막대가 그 자리를 쓰므로 이름표를 숨긴다.
  if (!layout || (app.selected && layout.item?.id === app.selected)) return null;
  const set = a.source === '사용자 설정',
    text = `키 ${a.height}cm`;
  const data = { 'data-tag-kind': set ? 'set' : 'draft', 'data-tag-text': text };
  // 가구를 고른 동안에는 가구 도구 막대가 자세를 맡으므로 이름표만 남긴다.
  if (!app.view.avatarBar || app.selected || s.roomId !== home.roomId)
    return (
      <button
        class={`stage-tag avatar-tag tape ${set ? 'is-set' : 'is-draft'}`}
        data-avatar-tag
        aria-label={`${text} 아바타, 자세 바꾸기`}
        title={set ? '직접 정한 키, 누르면 자세를 바꿔요' : '비교용 기본 키, 누르면 자세를 바꿔요'}
        onClick={() => {
          store.switchSpace(home.roomId);
          store.pickAvatar();
        }}
        {...data}
      >
        {text}
      </button>
    );
  return (
    <div class="stage-tag avatar-bar" data-avatar-tag role="group" aria-label="아바타 자세">
      <button
        class={`tape ${set ? 'is-set' : 'is-draft'}`}
        aria-label={`${text}, 키 바꾸기`}
        title="키 바꾸기"
        onClick={() => store.openTool('avatar')}
        {...data}
      >
        {text}
      </button>
      <div class="segmented" role="group" aria-label="자세">
        {Object.entries(POSE_SHORT).map(([pose, label]) => (
          <button
            key={pose}
            data-pose={pose}
            class={layout.pose === pose ? 'is-active' : ''}
            aria-pressed={layout.pose === pose}
            disabled={pose !== 'standing' && !store.poseTarget(pose)}
            title={
              pose !== 'standing' && !store.poseTarget(pose)
                ? pose === 'lying'
                  ? '이 방에 침대를 놓으면 누울 수 있어요'
                  : '이 방에 의자나 소파를 놓으면 앉을 수 있어요'
                : POSES[pose]
            }
            onClick={() => store.setPose(pose)}
          >
            {label}
          </button>
        ))}
      </div>
      {layout.pose === 'standing' && (
        <button
          class="bar-btn bar-turn"
          aria-label="아바타 90도 돌리기"
          title="90° 돌리기"
          onClick={() => store.updateAvatar({ angle: a.angle + 90 }, null)}
        >
          <Icon name="rotate-cw" />
        </button>
      )}
      <button
        class="bar-btn"
        aria-label="아바타 숨기기"
        title="아바타 숨기기"
        onClick={() => store.updateAvatar({ enabled: false }, null)}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
const POSE_SHORT = { standing: '서기', sitting: '앉기', lying: '눕기' };

// 2D에서 고른 문 위에 뜨는 막대. 문은 끌어서 옮기고, 폭·여는 방향·막기는 여기서 바꾼다.
function DoorBar() {
  const s = app.state,
    ids = app.view.door;
  if (!ids) return null;
  const link = connections(spaces(s), s.floorplan).find(
    (c) => c.ids.includes(ids[0]) && c.ids.includes(ids[1]),
  );
  if (!link?.opening) return null;
  const [a, b] = link.ids,
    cm = Math.round(link.width * 100),
    set = link.exterior ? !!link.door.widthSet : link.door.width !== undefined,
    max = Math.min(DOOR.max * 100, Math.floor((link.length - 0.1) * 100 + 1e-6));
  // 트인 통로는 폭·여는 방향이 없다. 문으로 바꾸거나 벽으로 막는 것만 둔다.
  if (link.door.open)
    return (
      <div
        class="stage-tag door-bar"
        data-door-bar
        role="group"
        aria-label={`${josa(link.names[0], '과/와')} ${link.names[1]} 사이 트인 통로`}
      >
        <span class="tape is-draft" title="사진에서 벽 없이 이어진 바닥으로 읽었어요">
          트인 통로 {cm}cm
        </span>
        <button class="bar-btn bar-text" onClick={() => store.setDoor(a, b, { open: false })}>
          문으로 바꾸기
        </button>
        <button class="bar-btn bar-text" data-door-close onClick={() => store.closeDoor(a, b)}>
          벽으로 막기
        </button>
        <button
          class="bar-btn"
          aria-label="문 막대 닫기"
          title="닫기"
          onClick={() => store.pickDoor(null)}
        >
          <Icon name="x" />
        </button>
      </div>
    );
  return (
    <div
      class="stage-tag door-bar"
      data-door-bar
      role="group"
      aria-label={
        link.exterior
          ? `${link.names[0]} 외부 현관문`
          : `${josa(link.names[0], '과/와')} ${link.names[1]} 사이 문`
      }
    >
      <button
        class="bar-btn"
        aria-label="문 폭 5cm 줄이기"
        title="폭 줄이기"
        disabled={cm - 5 < DOOR.min * 100}
        onClick={() => store.setDoor(a, b, { width: (cm - 5) / 100 })}
      >
        <Icon name="minus" />
      </button>
      <span
        class={`tape ${set ? 'is-set' : 'is-draft'}`}
        data-door-width
        title={set ? '직접 정한 문 폭' : '문 폭 80cm는 가정값이에요. 실제 문에 맞게 바꿔 주세요'}
      >
        문 {cm}cm
      </span>
      <button
        class="bar-btn"
        aria-label="문 폭 5cm 늘리기"
        title="폭 늘리기"
        disabled={cm + 5 > max}
        onClick={() => store.setDoor(a, b, { width: (cm + 5) / 100 })}
      >
        <Icon name="plus" />
      </button>
      <button
        class="bar-btn"
        aria-label="문 여는 방향 바꾸기"
        title="여는 방향 바꾸기"
        onClick={() => store.setDoor(a, b, { flip: !link.door.flip })}
      >
        <Icon name="flip" />
      </button>
      {link.exterior && (
        <button
          class="bar-btn bar-text"
          onClick={() => {
            store.switchSpace(a);
            store.openTool('entry-door');
          }}
        >
          현관문 설정
        </button>
      )}
      <button class="bar-btn bar-text" data-door-close onClick={() => store.closeDoor(a, b)}>
        문 막기
      </button>
      <button
        class="bar-btn"
        aria-label="문 막대 닫기"
        title="닫기"
        onClick={() => store.pickDoor(null)}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}

const SIDE_NAMES = { right: '오른쪽', left: '왼쪽', back: '위쪽', front: '아래쪽' };
// 집 전체 위쪽의 공간 추가 버튼. 고른 공간에서 비어 있는 첫 벽의 고르기 창을 연다.
function AddSpaceButton({ trigger }) {
  const sides = store.freeSides(),
    full = spaces(app.state).length >= 12,
    open = !!app.view.addSide;
  return (
    <button
      class={`add-space on-stage ${open ? 'is-open' : ''}`}
      id="add-space"
      aria-label="방 추가"
      aria-expanded={open}
      disabled={!sides.length}
      title={
        full
          ? '공간은 12개까지 만들 수 있어요'
          : sides.length
            ? `${app.state.name} 옆에 공간 붙이기`
            : '고른 공간 둘레에 붙일 자리가 없어요. 다른 공간을 고르거나 옮겨 주세요'
      }
      onClick={(event) => {
        trigger.current = event.currentTarget;
        store.pickAddSide(open ? null : sides[0]);
      }}
    >
      <Icon name="plus" size={16} />
      <span>추가</span>
    </button>
  );
}
// 집 전체에서 고른 공간의 벽 바깥에 뜨는 + 손잡이. 누르면 그 벽에 붙일 공간을 고른다.
function AddHandles({ trigger }) {
  const s = app.state;
  const sides = store.freeSides(),
    picked = app.view.addSide;
  return (
    <>
      {sides.map((side) => (
        <button
          key={side}
          class={`stage-tag add-handle ${picked === side ? 'is-open' : ''}`}
          data-add-side={side}
          aria-label={`${s.name} ${SIDE_NAMES[side]}에 공간 붙이기`}
          aria-expanded={picked === side}
          title={`${SIDE_NAMES[side]}에 공간 붙이기`}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            store.pickAddSide(picked === side ? null : side);
          }}
        >
          <Icon name="plus" size={16} />
        </button>
      ))}
    </>
  );
}
// 그 벽에 붙일 공간 고르기. 가리키거나 초점을 두면 도면에 자리와 크기가 점선으로 보인다.
// 좁은 화면에서는 모형을 가리지 않게 방 아래 도구 줄 위에 옆으로 넘기는 줄로 깐다.
function AddRoomPop({ side, sides, onClose }) {
  const ref = useRef(null);
  useLayoutEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div class="editor-pop add-pop-standalone" data-add-list role="group" aria-label="방 추가">
      <div class="editor-pop-head">
        <strong>방 추가</strong>
        <button class="icon-btn" aria-label="방 추가 닫기" onClick={onClose}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <label class="editor-side">
        <span>붙일 위치</span>
        <select
          ref={ref}
          value={side}
          onChange={(event) => store.pickAddSide(event.currentTarget.value)}
        >
          {sides.map((key) => (
            <option key={key} value={key}>
              {SIDE_NAMES[key]}
            </option>
          ))}
        </select>
      </label>
      <div
        class="add-grid"
        onPointerLeave={() => store.previewSpace(null)}
        onFocusOut={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) store.previewSpace(null);
        }}
      >
        {Object.entries(ROOM_TYPES).map(([type, info]) => {
          const fits = store.spaceFits(type, side);
          return (
            <button
              key={type}
              data-add-type={type}
              disabled={!fits}
              onPointerEnter={() => fits && store.previewSpace(type, side)}
              onFocus={() => fits && store.previewSpace(type, side)}
              onClick={() => {
                store.addSpace(type, { side });
                document.getElementById('add-space')?.focus();
              }}
            >
              <Icon name={info.icon} size={16} />
              <span>{info.name}</span>
              <small class="mono">{fits ? store.spaceSize(type) : '자리 부족'}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FloorplanControls({ addTrigger }) {
  const ref = useRef(null);
  const cancel = useRef(null);
  const [confirm, setConfirm] = useState(false);
  const state = app.state;
  const list = spaces(state);
  const side = app.view.addSide;
  const editing = app.view.roomEditor;
  const deleting = confirm && !side && !editing;
  const closeAdd = (restoreFocus) => {
    store.pickAddSide(null);
    if (!restoreFocus) return;
    const trigger = addTrigger.current?.isConnected
      ? addTrigger.current
      : document.getElementById('add-space');
    trigger?.focus({ preventScroll: true });
  };
  const close = (event) => {
    const escape = event?.key === 'Escape';
    if (!escape && event?.target?.closest?.('[data-add-side]')) return;
    if (side) closeAdd(escape);
    else if (escape) document.getElementById(editing ? 'edit-space' : 'delete-space')?.focus();
    if (editing) store.setRoomEditor(false);
    if (confirm) setConfirm(false);
  };
  useOutside(ref, close, Boolean(side || editing || confirm));
  useEffect(() => setConfirm(false), [state.roomId]);
  useEffect(() => {
    if (side || editing) setConfirm(false);
  }, [side, editing]);
  useLayoutEffect(() => {
    if (deleting) cancel.current?.focus();
  }, [deleting]);
  return (
    <div class="floorplan-controls" ref={ref} role="group" aria-label="방 편집 도구">
      <SpacePicker
        label="선택한 방"
        value={state.roomId}
        options={spaceOptions(list)}
        onPick={(id) => store.switchSpace(id)}
      />
      <AddSpaceButton trigger={addTrigger} />
      <button
        id="edit-space"
        class="editor-command on-stage"
        aria-label="방 편집"
        aria-expanded={editing}
        onClick={() => {
          setConfirm(false);
          store.setRoomEditor(!editing);
        }}
      >
        <Icon name="pencil" size={16} />
        <span>편집</span>
      </button>
      <button
        id="delete-space"
        class="editor-command on-stage"
        aria-label="방 삭제"
        aria-expanded={deleting}
        disabled={list.length < 2}
        title={list.length < 2 ? '마지막 남은 방은 삭제할 수 없어요' : '선택한 방과 가구 삭제'}
        data-room-delete
        onClick={() => {
          if (editing) store.setRoomEditor(false);
          if (side) store.pickAddSide(null);
          setConfirm(!confirm);
        }}
      >
        <Icon name="trash-2" size={16} />
        <span>삭제</span>
      </button>
      {editing && <RoomEditor key={state.roomId} room={state.room} name={state.name} />}
      {side && <AddRoomPop side={side} sides={store.freeSides()} onClose={() => closeAdd(true)} />}
      {deleting && (
        <div class="editor-pop delete-room-pop" role="group" aria-label="방 삭제 확인">
          <strong>{josa(state.name, '을/를')} 삭제할까요?</strong>
          {state.items.length > 0 && <p>이 방의 가구 {state.items.length}개도 함께 삭제돼요.</p>}
          <p>실행 취소로 되돌릴 수 있어요.</p>
          <div class="editor-pop-foot">
            <button
              class="btn small"
              ref={cancel}
              onClick={() => {
                setConfirm(false);
                document.getElementById('delete-space')?.focus();
              }}
            >
              취소
            </button>
            <button
              class="btn small delete-room-confirm"
              data-room-delete-confirm
              onClick={() => {
                setConfirm(false);
                store.deleteSpace(state.roomId);
                document.querySelector('.space-picker-trigger')?.focus();
              }}
            >
              삭제
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function RoomTags() {
  const { state } = app;
  return spaces(state).map((room) => {
    const selected = room.roomId === state.roomId;
    const dims = `${room.room.w} × ${room.room.d}m`;
    return (
      <div
        key={room.roomId}
        class={`stage-tag room-tag ${selected ? 'is-selected' : ''}`}
        data-room-tag={room.roomId}
      >
        <span
          class="tag-main"
          title={`${room.name} ${dims}`}
          data-tag-kind={selected ? 'selected' : 'room'}
          data-tag-text={state.dimensions ? `${room.name} ${dims}` : room.name}
        >
          <Icon name={ROOM_TYPES[room.room.type].icon} size={14} />
          <span class="tag-name">{room.name}</span>
          {state.dimensions && <span class="tag-dims mono">{dims}</span>}
        </span>
      </div>
    );
  });
}

export function Stage({ mobile, sheetRef }) {
  const hostHouse = useRef(null),
    host3d = useRef(null),
    stageRef = useRef(null),
    barRef = useRef(null),
    tagsRef = useRef(null),
    addTrigger = useRef(null);
  const bounds = () => {
    const css = getComputedStyle(document.documentElement),
      r = stageRef.current.getBoundingClientRect(),
      footer = stageRef.current.querySelector('.stage-bottom')?.getBoundingClientRect(),
      warning = stageRef.current.querySelector('.stage-warning')?.getBoundingClientRect();
    return {
      r,
      left: 8,
      bottom: Math.min(
        r.height - (parseFloat(css.getPropertyValue('--inset-bottom')) || 0) - 8,
        footer?.height ? footer.top - r.top - 8 : Infinity,
        warning?.height ? warning.top - r.top - 8 : Infinity,
      ),
      top: 56,
    };
  };
  const placeBar = () => {
    const bar = barRef.current,
      stage = stageRef.current;
    if (!bar || !stage || !app.selected) return;
    const { r, left, bottom, top } = bounds(),
      bw = bar.offsetWidth,
      bh = bar.offsetHeight;
    // 선택 도구는 아래의 같은 자리를 쓴다. 긴 이름이나 시점 변화로 가구 위를 오가며 가리지 않게 한다.
    const x = Math.max(left, (r.width - bw) / 2),
      y = Math.max(top + 8, bottom - bh);
    bar.style.opacity = '1';
    bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  // 이름표를 장면의 기준점에 붙인다. 3D에서는 겹치는 이름표를 아래로 밀어 서로 가리지 않게 한다.
  const placeTags = () => {
    const layer = tagsRef.current,
      sc = activeScene();
    if (!layer || !stageRef.current || !sc) return;
    const { r, left, bottom, top } = bounds(),
      placed = [];
    // 가구 도구 막대가 떠 있으면 이름표가 그 아래로 숨지 않게 자리를 비켜 준다.
    const bar = barRef.current;
    if (bar && !bar.hidden && bar.style.opacity !== '0' && app.selected) {
      const b = bar.getBoundingClientRect();
      placed.push({ x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height });
    }
    // 문 막대가 떠 있는 동안 그 밑에 깔리는 이름표는 밀어내지 않고 잠시 숨긴다. 밀려난 이름표가 문을 덮지 않게 한다.
    let guard = null;
    const put = (el, x, y) => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      x = Math.max(left, Math.min(r.width - w - 8, x));
      y = Math.max(top, Math.min(bottom - h, y));
      if (
        guard &&
        x < guard.x + guard.w + 4 &&
        x + w + 4 > guard.x &&
        y < guard.y + guard.h + 4 &&
        y + h + 4 > guard.y
      ) {
        el.style.visibility = 'hidden';
        return;
      }
      for (const o of placed)
        if (x < o.x + o.w + 4 && x + w + 4 > o.x && y < o.y + o.h + 4 && y + h + 4 > o.y)
          y = o.y + o.h + 4;
      placed.push({ x, y, w, h });
      el.style.visibility = '';
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };
    // 고른 문의 막대는 문 바로 위에 두고, 이름표는 그 자리를 비켜 간다.
    const doorBar = layer.querySelector('[data-door-bar]'),
      doorAt = doorBar && sc.doorAnchor?.(app.view.door);
    if (doorBar && (!doorAt || !doorAt.visible)) doorBar.style.visibility = 'hidden';
    else if (doorBar) {
      put(
        doorBar,
        doorAt.x - r.left - doorBar.offsetWidth / 2,
        // 세로 벽의 문은 위아래로 길다. 문과 열리는 호를 가리지 않게 문 위쪽 끝보다 위에 둔다.
        doorAt.y - r.top - (doorAt.vertical ? doorAt.half : 0) - doorBar.offsetHeight - 14,
      );
      guard = placed[placed.length - 1];
    }
    const tags = [...layer.querySelectorAll('[data-room-tag]')]
      .map((el) => ({ el, p: sc.tagAnchor?.(el.dataset.roomTag) }))
      // 고른 공간의 이름표를 먼저 놓아 제 자리를 지키게 하고, 나머지는 위에서부터 놓는다.
      .sort(
        (a, b) =>
          b.el.classList.contains('is-selected') - a.el.classList.contains('is-selected') ||
          (a.p?.y || 0) - (b.p?.y || 0),
      );
    const share = (r.width - left - 8) / Math.max(1, tags.length),
      density = share >= 150 ? 0 : share >= 80 ? 1 : 2;
    const placeTag = ({ el, p }) => {
      if (!p || !p.visible) {
        el.style.visibility = 'hidden';
        return;
      }
      // 좁은 공간에서는 크기 표시를 먼저 접고, 더 좁으면 아이콘만 남긴다. 고른 공간은 줄이지 않는다.
      // 2D는 방 폭으로, 방 밖에 놓이는 3D는 공간 수와 화면 폭으로 정해 매 프레임 바뀌지 않게 한다.
      const selected = el.classList.contains('is-selected'),
        room = p.corner && !selected ? p.width - 16 : Infinity,
        name = el.querySelector('.tag-name')?.textContent.length || 0,
        crowd = p.corner || selected ? 0 : density;
      el.classList.toggle('is-icon', room < 64 || crowd === 2);
      el.classList.toggle('is-narrow', room < name * 12 + 112 || crowd >= 1);
      // 드레스룸·실외기실처럼 1m 안팎인 방은 아이콘을 빼고 이름을 끝까지 보인다.
      el.classList.toggle('is-bare', room >= 64 && room < name * 12 + 40);
      el.style.maxWidth =
        Number.isFinite(room) && room >= 64 ? `${Math.max(44, Math.round(room))}px` : '';
      if (p.corner) put(el, p.x - r.left + 8, p.y - r.top + 8);
      else put(el, p.x - r.left - el.offsetWidth / 2, p.y - r.top - el.offsetHeight - 4);
    };
    // 고른 공간의 이름표를 먼저 놓고, + 손잡이가 그 옆으로 비킨 뒤, 나머지 이름표가 빈자리를 찾는다.
    const chosen = tags.filter((t) => t.el.classList.contains('is-selected'));
    chosen.forEach(placeTag);
    // + 손잡이는 벽 가운데 바깥에 둔다. 이름표와 겹치면 벽을 따라 옆으로 비켜 둘 다 누를 수 있게 한다.
    const sides = sc.sideAnchors?.() || [];
    // 문은 눌러서 고르고 끌어 옮기는 자리다. 손잡이가 그 위에 놓이지 않게 한다.
    const doorways = (sc.doorSpots?.() || []).map((d) =>
      d.vertical
        ? { x: d.x - r.left - 16, y: d.y - r.top - d.half - 8, w: 32, h: d.half * 2 + 16 }
        : { x: d.x - r.left - d.half - 8, y: d.y - r.top - 16, w: d.half * 2 + 16, h: 32 },
    );
    for (const el of layer.querySelectorAll('[data-add-side]')) {
      const p = sides.find((a) => a.side === el.dataset.addSide);
      if (!p || !p.visible) {
        el.style.visibility = 'hidden';
        continue;
      }
      const w = el.offsetWidth,
        h = el.offsetHeight,
        hits = (x, y) =>
          [...placed, ...doorways].some(
            (o) => x < o.x + o.w + 4 && x + w + 4 > o.x && y < o.y + o.h + 4 && y + h + 4 > o.y,
          );
      let x = p.x - r.left - w / 2,
        y = p.y - r.top - h / 2;
      if (hits(x, y) && p.along) {
        const reach = Math.max(0, p.span / 2 - w / 2);
        for (let t = 12; t <= reach; t += 12) {
          const free = [t, -t].find((n) => !hits(x + p.along[0] * n, y + p.along[1] * n));
          if (free !== undefined) {
            x += p.along[0] * free;
            y += p.along[1] * free;
            break;
          }
        }
      }
      // 화면 밖이나 방 위 도구·아래 시트에 가리는 손잡이, 비킬 자리가 없어 문을 덮는 손잡이는 숨긴다.
      const onDoor = doorways.some(
        (o) => x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + h > o.y,
      );
      if (onDoor || x < left - 4 || x + w > r.width - 4 || y < top || y + h > bottom) {
        el.style.visibility = 'hidden';
        continue;
      }
      el.style.visibility = '';
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      placed.push({ x, y, w, h });
    }
    tags.filter((t) => !chosen.includes(t)).forEach(placeTag);
    const tag = layer.querySelector('[data-avatar-tag]'),
      p = tag && sc.avatarAnchor?.();
    if (tag && (!p || !p.visible)) tag.style.visibility = 'hidden';
    else if (tag)
      put(
        tag,
        p.x - r.left - tag.offsetWidth / 2,
        p.below ? p.y - r.top + 6 : p.y - r.top - tag.offsetHeight - 6,
      );
  };
  const place = () => {
    placeBar();
    placeTags();
  };
  useEffect(() => {
    app.scenes.house = new HouseScene(hostHouse.current, app.state, {
      ...store.sceneCallbacks,
      selectSpace: store.switchSpace,
      editSpace: store.editSpace,
    });
    // 저장하는 이미지에도 화면의 이름표를 같은 자리에 그린다.
    app.scenes.tags = () => {
      const stage = stageRef.current.getBoundingClientRect();
      return [...(tagsRef.current?.querySelectorAll('[data-tag-kind]') || [])]
        .filter((el) => el.closest('.stage-tag').style.visibility !== 'hidden')
        .map((el) => {
          const b = el.getBoundingClientRect();
          return {
            x: b.left - stage.left,
            y: b.top - stage.top,
            w: b.width,
            h: b.height,
            kind: el.dataset.tagKind,
            text: el.dataset.tagText,
          };
        });
    };
    const fontsReady = document.fonts?.ready || Promise.resolve();
    fontsReady.then(() => {
      clearTapes();
      syncScene();
    });
    syncScene();
    const unsub = store.subscribe((kind) => {
      if (kind === 'move') return place();
      // 끄는 동안 바로 옮긴 3D 가구도 취소하면 원래 자리로 다시 그린다.
      if (kind === 'restore-move') last3d.items = null;
      syncScene();
      syncThree();
      requestAnimationFrame(place);
    });
    const applyInsets = () => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      const r = sheet.getBoundingClientRect();
      const stage = stageRef.current.getBoundingClientRect();
      const isMobile = innerWidth < 900;
      const overlap = Math.max(0, stage.bottom - r.top);
      const sheetBottom = isMobile || sheet.classList.contains('is-collapsed') ? overlap : 0;
      const insets = { top: 64, bottom: sheetBottom + (isMobile ? 48 : 56) };
      document.documentElement.style.setProperty('--inset-bottom', `${sheetBottom}px`);
      document.documentElement.style.setProperty(
        '--controls-bottom',
        `${isMobile ? sheetBottom : 0}px`,
      );
      lastInsets = insets;
      app.scenes.house?.setInsets(insets);
      app.scenes.three?.setInsets(insets);
      place();
    };
    const ro = new ResizeObserver(applyInsets);
    if (sheetRef.current) ro.observe(sheetRef.current);
    ro.observe(stageRef.current);
    window.addEventListener('resize', applyInsets);
    const t = setTimeout(applyInsets, 50);
    return () => {
      unsub();
      ro.disconnect();
      clearTimeout(t);
      window.removeEventListener('resize', applyInsets);
      app.scenes.house?.dispose();
      app.scenes.house = null;
      app.scenes.three?.dispose();
      app.scenes.three = null;
    };
  }, []);
  // 3D 장면은 처음 켤 때 불러온다. 평면도만 쓰는 사람은 three.js를 받지 않는다.
  const three = app.view.three,
    threeRoom = three && app.view.threeRoom,
    // 평면도와 3D 방 하나에서는 가구 막대, 배치 경고, 창문 손잡이를 쓴다. 집 전체 3D는 둘러보기다.
    editable = !three || threeRoom;
  const walking = three && !threeRoom && !!app.view.walk;
  // 걷기를 시작하면 무대에 초점을 두어 키보드로 바로 걷고, 끝나면 시작 버튼으로 돌려준다.
  const wasWalking = useRef(false);
  useEffect(() => {
    if (walking && !wasWalking.current) stageRef.current?.focus({ preventScroll: true });
    if (!walking && wasWalking.current) document.getElementById('walk-start')?.focus();
    wasWalking.current = walking;
  }, [walking]);
  useEffect(() => {
    if (!three) return;
    if (app.scenes.three) {
      syncThree(true);
      return;
    }
    let gone = false;
    import('../scene.js')
      .then(({ RoomScene }) => {
        if (gone || app.scenes.three || !app.view.three) return;
        try {
          app.scenes.three = new RoomScene(host3d.current, threeState, {
            ...store.sceneCallbacks,
            // 집 전체에서는 방을 눌러 고르고, 두 번 누르면 그 방만 띄워 편집한다.
            selectSpace: store.switchSpace,
            editSpace: (id) => {
              store.switchSpace(id);
              store.setThreeRoom(true);
            },
            frame: place,
          });
        } catch (e) {
          console.warn('3D unavailable:', e?.message);
          store.setThree(false);
          store.toast('이 기기에서 3D를 준비하지 못해 평면도로 돌아왔어요.');
          return;
        }
        if (lastInsets) app.scenes.three.setInsets(lastInsets);
        syncThree(true);
      })
      .catch((e) => {
        if (gone || !app.view.three) return;
        // 배포 전에 연 화면은 지워진 3D 파일을 찾다 실패한다.
        console.warn('3D load failed:', e?.message);
        store.setThree(false);
        store.toast('새 버전이 올라와 3D를 불러오지 못했어요. 새로고침해 주세요.');
      });
    return () => {
      gone = true;
    };
  }, [three]);
  useEffect(() => {
    app.scenes.house?.draw();
    requestAnimationFrame(place);
  }, [app.view.collapsed, app.view.sheet, mobile]);

  const s = app.state,
    warn = layoutWarnings(s);
  const [problemItems, problemLabel] =
    [
      [warn.oversized, '방을 넘는 가구'],
      [warn.blockedDoors, '문 앞을 막는 가구'],
      [warn.blockedWindows, '창 앞을 가리는 가구'],
      [warn.conflicts, '겹친 가구'],
    ].find(([ids]) => ids.size) || [];
  const findProblemItem = () => {
    const ids = [...problemItems];
    store.select(ids[(ids.indexOf(app.selected) + 1) % ids.length]);
  };
  const avatarOn = !!avatarLayout(s);
  const history = (
    <div class="tool-group">
      <button
        class="icon-btn on-stage"
        id="undo"
        aria-label="실행 취소"
        title="실행 취소 (⌘/Ctrl Z)"
        disabled={!app.history.length}
        onClick={store.undo}
      >
        <Icon name="undo-2" />
      </button>
      <button
        class="icon-btn on-stage"
        id="redo"
        aria-label="다시 실행"
        title="다시 실행 (⌘/Ctrl ⇧ Z)"
        disabled={!app.future.length}
        onClick={store.redo}
      >
        <Icon name="redo-2" />
      </button>
    </div>
  );
  return (
    <main
      class={`stage ${walking ? 'is-walking' : ''}`}
      ref={stageRef}
      tabIndex={-1}
      aria-label={
        three
          ? threeRoom
            ? app.state.name + ' 3D 편집기'
            : '집 전체 3D 편집기'
          : '집 전체 평면도 편집기'
      }
    >
      <div id="viewport-house" class="viewport" ref={hostHouse} hidden={three} />
      <div id="viewport-3d" class="viewport" ref={host3d} hidden={!three} />
      <div class="stage-tags" ref={tagsRef} hidden={three && !threeRoom}>
        {!three && (
          <>
            <RoomTags />
            <AddHandles trigger={addTrigger} />
            <DoorBar />
          </>
        )}
        <AvatarTag />
      </div>
      {editable && !walking && <WindowControls />}
      {walking && <WalkHud />}
      {app.view.film && <FilmReview film={app.view.film} />}
      <div class="stage-top">
        {three ? (
          // 2D의 방 선택 칸과 같은 모양이다. 집 전체는 둘러보기, 방을 고르면 그 방만 띄워 편집한다.
          <div class="floorplan-controls" role="group" aria-label="3D로 볼 공간">
            <SpacePicker
              label="3D로 볼 공간"
              value={threeRoom ? app.state.roomId : 'house'}
              options={[
                ...(spaces(app.state).length > 1
                  ? [{ value: 'house', label: '집 전체', icon: 'house', meta: '둘러보기' }]
                  : []),
                ...spaceOptions(spaces(app.state)),
              ]}
              onPick={(id) => {
                if (id === 'house') return store.setThreeRoom(false);
                store.switchSpace(id);
                store.setThreeRoom(true);
              }}
            />
            {!threeRoom && !walking && spaces(app.state).length > 1 && (
              <button
                class="editor-command on-stage"
                aria-label={`${app.state.name} 3D로 편집`}
                title={`${app.state.name}만 띄워 가구를 편집해요`}
                onClick={() => store.setThreeRoom(true)}
              >
                <Icon name="pencil" size={16} />
                <span>방 편집</span>
              </button>
            )}
          </div>
        ) : (
          <FloorplanControls addTrigger={addTrigger} />
        )}
        <div class="stage-tools">
          {!mobile && (
            <button
              type="button"
              class="add-space walk-start"
              id="walk-start"
              aria-label="1인칭으로 걷기"
              title="내 키 눈높이로 집 안을 걸어 다니고 의자·소파·침대에 앉아 봐요"
              onClick={() => store.startWalk()}
            >
              <Icon name="footprints" size={16} />
              <span class="walk-label-full">1인칭으로 걷기</span>
              <span class="walk-label-short" aria-hidden="true">
                걷기
              </span>
            </button>
          )}
          {!mobile && history}
          <MoreMenu mobile={mobile} />
        </div>
      </div>
      {editable && problemItems && (
        <div class="stage-warning" id="warning">
          <Icon name="triangle-alert" size={16} />
          <span role="status">
            {problemLabel} {problemItems.size}개
          </span>
          <button class="link" aria-label={`${problemLabel} 찾기`} onClick={findProblemItem}>
            찾기
          </button>
          <button class="link" onClick={() => store.relocate('배치 경고 정리')}>
            자동 정리
          </button>
        </div>
      )}
      {app.draft && !app.selected && (
        <div class="draft-note" role="status">
          <span class="tape is-draft">점선</span>
          {TYPES[app.draft.type].name} 초안을 아직 놓지 않았어요
          <button
            class="link"
            disabled={store.photoCaptionBusy()}
            onClick={() => store.placeDraft()}
          >
            놓기
          </button>
          <button class="link" onClick={() => store.discardDraft()}>
            취소
          </button>
        </div>
      )}
      {editable && <ObjectBar barRef={barRef} />}
      <div class="stage-bottom">
        {mobile ? (
          history
        ) : (
          <span class="stage-hint">
            {three
              ? threeRoom
                ? '가구 끌어 이동 · 빈 곳 끌어 회전'
                : '끌어서 회전 · 방 선택 후 편집'
              : '가구·방을 끌어 옮기기'}
          </span>
        )}
        <div class="tool-group">
          <button
            class={`icon-btn on-stage ${avatarOn ? 'is-on' : ''}`}
            id="avatar-toggle"
            aria-pressed={avatarOn}
            aria-label="내 키 아바타 표시"
            title={avatarOn ? '아바타 숨기기' : '아바타를 세워 내 키로 크기 비교'}
            onClick={() => {
              if (mobile && !avatarOn && app.view.sheet === 'full') store.setSheet('half');
              store.toggleAvatar();
            }}
          >
            <Icon name="person-standing" />
            <span class="stage-control-label">내 키</span>
          </button>
          {!mobile && (
            <>
              <button
                class={`icon-btn on-stage ${s.grid ? 'is-on' : ''}`}
                id="grid"
                aria-pressed={s.grid}
                aria-label="격자 표시"
                title="격자 50cm, 화장실 타일 30cm"
                onClick={() => store.toggle('grid')}
              >
                <Icon name="grid-2x2" />
                <span class="stage-control-label">격자</span>
              </button>
              <button
                class={`icon-btn on-stage ${s.snap ? 'is-on' : ''}`}
                id="snap"
                aria-pressed={s.snap}
                aria-label="5cm 단위 이동"
                title="5cm 단위로 움직이기"
                onClick={() => store.toggle('snap')}
              >
                <Icon name="magnet" />
                <span class="stage-control-label">5cm</span>
              </button>
            </>
          )}
          <button
            class={`icon-btn on-stage ${s.dimensions ? 'is-on' : ''}`}
            id="dimension"
            aria-pressed={s.dimensions}
            aria-label="치수 표시"
            title="치수와 이름표의 크기 표시"
            onClick={() => store.toggle('dimensions')}
          >
            <Icon name="ruler" />
            <span class="stage-control-label">치수</span>
          </button>
        </div>
        <div class="tool-group">
          <button
            class="icon-btn on-stage"
            id="home"
            aria-label="집 전체를 화면에 맞추기"
            title="집 전체를 화면에 맞추기"
            onClick={() => (three ? app.scenes.three?.home() : app.scenes.house?.draw())}
          >
            <Icon name="maximize-2" />
            <span class="stage-control-label">맞춤</span>
          </button>
          {three && (
            <>
              <button
                class="icon-btn on-stage zoom-btn"
                aria-label="확대"
                onClick={() => app.scenes.three?.zoom(0.85)}
              >
                <Icon name="plus" />
              </button>
              <button
                class="icon-btn on-stage zoom-btn"
                aria-label="축소"
                onClick={() => app.scenes.three?.zoom(1.18)}
              >
                <Icon name="minus" />
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
