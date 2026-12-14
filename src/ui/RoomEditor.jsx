import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ROOM_TYPES } from '../catalog.js';
import * as store from '../app/store.js';
import { Icon } from './icons.js';
import { Action, Notice } from '../design/components.jsx';
import { roomLimit } from '../room-limits.js';
import './tool-controls.css';

export function RoomEditor({ room, name }) {
  const [error, setError] = useState('');
  const [type, setType] = useState(null);
  const [dirty, setDirty] = useState(false);
  const edited = useRef(new Set());
  const field = useRef(null);
  useLayoutEffect(() => field.current?.focus({ preventScroll: true }), []);
  const close = () => {
    store.setRoomEditor(false);
    document.getElementById('edit-space')?.focus();
  };
  const submit = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const error = store.updateSpace({
      name: edited.current.has('name') ? data.get('name') : undefined,
      type: type ?? undefined,
      dims: Object.fromEntries(
        ['w', 'd', 'h']
          .filter((key) => edited.current.has(key))
          .map((key) => [key, Number(data.get(key))]),
      ),
    });
    if (error) setError(error);
    else close();
  };
  const markEdited = (event) => {
    edited.current.add(event.currentTarget.name);
    setDirty(true);
    setError('');
  };
  return (
    <form class="editor-pop room-form" aria-label="방 편집" onSubmit={submit}>
      <div class="editor-pop-head">
        <strong>방 편집</strong>
        <button class="icon-btn" type="button" aria-label="방 편집 닫기" onClick={close}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div class="editor-fields">
        <label>
          방 이름
          <input
            ref={field}
            name="name"
            defaultValue={name}
            maxLength={100}
            onInput={markEdited}
            required
          />
        </label>
        <label>
          방 종류
          <select
            name="type"
            value={type ?? room.type}
            onChange={(event) => {
              setType(event.currentTarget.value);
              setDirty(true);
              setError('');
            }}
          >
            {Object.entries(ROOM_TYPES).map(([key, info]) => (
              <option key={key} value={key}>
                {info.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div class="editor-measures">
        {[
          ['w', '가로'],
          ['d', '세로'],
          ['h', '천장 높이'],
        ].map(([key, label]) => (
          <label key={key}>
            {label} (m)
            <input
              name={key}
              type="number"
              min={roomLimit(key)[0]}
              max="15"
              step={room[key] === Number(room[key].toFixed(2)) ? '0.01' : 'any'}
              defaultValue={room[key]}
              onInput={markEdited}
              required
            />
          </label>
        ))}
      </div>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <div class="editor-pop-foot">
        <Action variant="secondary" type="button" onClick={close}>
          취소
        </Action>
        <Action type="submit">저장</Action>
      </div>
      {dirty && <p class="room-unsaved">회전·창문 설정은 입력한 내용을 저장한 뒤 열어요.</p>}
      <div class="room-secondary-actions">
        <Action
          variant="secondary"
          type="button"
          data-room-turn
          disabled={dirty}
          aria-label="선택한 방 90도 돌리기"
          onClick={() => {
            if (!store.rotateSpace()) close();
          }}
        >
          <Icon name="rotate-cw" size={16} />
          90° 회전
        </Action>
        <Action
          variant="secondary"
          type="button"
          disabled={dirty}
          onClick={() => {
            store.setRoomEditor(false);
            store.openTool('windows');
          }}
        >
          창문 설정
        </Action>
      </div>
    </form>
  );
}
