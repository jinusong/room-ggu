import { useState } from 'preact/hooks';
import { app } from '../app/store.js';
import * as store from '../app/store.js';
import { Action, Field, Notice } from '../design/components.jsx';
import { Stepper } from './widgets.jsx';
import { ENTRY_WALLS, exteriorLinks } from '../floorplan.js';
import { spaces, layoutWarnings } from '../data.js';
import './tool-controls.css';

export function EntranceDoor() {
  const [error, setError] = useState('');
  const [wall, setWall] = useState('front');
  const s = app.state;
  if (s.room.type !== 'entry')
    return (
      <Notice title="현관 공간에서 설정해요">
        <p>방 추가에서 현관을 고르거나, 이 공간의 종류를 현관으로 바꿔 주세요.</p>
        <Action variant="secondary" onClick={() => store.openTool('room-type')}>
          공간 유형 고르기
        </Action>
      </Notice>
    );
  const link = exteriorLinks(spaces(s), s.floorplan).find((l) => l.ids[0] === s.roomId);
  const door = link?.door;
  const change = (patch, opts) => {
    const e = store.setEntrance(s.roomId, patch, opts);
    setError(e || '');
    return e;
  };
  const blocked = layoutWarnings(s).blockedDoors;
  return (
    <div class="entrance-tool">
      <h3>외부 현관문</h3>
      <p class="surface-hint">{s.name}에서 집 밖으로 나가는 문이에요.</p>
      <Field label="현관문을 놓을 벽">
        {({ id }) => (
          <select
            id={id}
            value={door?.wall || wall}
            onChange={(e) => {
              const v = e.currentTarget.value;
              if (door) {
                if (change({ wall: v })) e.currentTarget.value = door.wall;
              } else setWall(v);
            }}
          >
            {Object.entries(ENTRY_WALLS).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      {!door ? (
        <div class="surface-foot">
          <span>폭 80cm의 가정 문으로 시작해요.</span>
          <Action onClick={() => change({ wall, automatic: true })}>현관문 놓기</Action>
        </div>
      ) : door.closed ? (
        <Action onClick={() => change({ closed: false })}>현관문 다시 열기</Action>
      ) : (
        <>
          <div class="steppers">
            <Stepper
              label="위치"
              ariaLabel="현관문 위치, 벽 끝에서"
              value={Math.round((link.center - link.width / 2 - link.wall.start) * 100)}
              unit="cm"
              step={5}
              min={5}
              max={Math.round((link.length - link.width) * 100) - 5}
              source={door.positionSet ? '사용자 설정' : '자동 위치'}
              onFocus={() => store.beginEdit(`entrance-${s.roomId}-edge`)}
              onBlur={store.endEdit}
              onLive={(v) => change({ edge: v / 100, exact: true }, { live: true })}
              onCommit={(v) => change({ edge: v / 100, exact: true })}
            />
            <Stepper
              label="문 폭"
              ariaLabel="현관문 폭"
              value={Math.round(door.width * 100)}
              unit="cm"
              step={5}
              min={60}
              max={Math.min(120, Math.floor((link.length - 0.1) * 100 + 1e-6))}
              source={door.widthSet ? '사용자 설정' : '가정값'}
              onFocus={() => store.beginEdit(`entrance-${s.roomId}-width`)}
              onBlur={store.endEdit}
              onLive={(v) => change({ width: v / 100 }, { live: true })}
              onCommit={(v) => change({ width: v / 100 })}
            />
          </div>
          <p>{door.flip ? '집 바깥쪽으로 열려요.' : '현관 안쪽으로 열려요.'}</p>
          <div class="chips-row">
            <Action variant="secondary" onClick={() => change({ flip: !door.flip })}>
              {door.flip ? '안쪽으로 열기' : '바깥쪽으로 열기'}
            </Action>
            <Action
              variant="quiet"
              onClick={() => {
                store.removeEntrance(s.roomId);
                setError('');
              }}
            >
              현관문 삭제
            </Action>
          </div>
          {!!blocked.size && (
            <Notice tone="warning">
              문 앞을 막는 가구가 있어요. 신발장과 다른 가구를 옮겨 출입 공간을 비워 주세요.
            </Notice>
          )}
          <details class="tool-disclosure">
            <summary>문 치수와 배치 안내</summary>
            <p class="surface-hint">
              다른 공간과 맞닿은 구간과 창문은 피해서 놓아요. 평면도에서 문을 끌어 옮기거나 여기서
              고치면 2D·3D에 함께 반영돼요. 문 높이는 2.05m 가정이니 실제 문과 맞는지 확인해 주세요.
            </p>
          </details>
        </>
      )}
    </div>
  );
}
