import * as store from '../app/store.js';
import { app } from '../app/store.js';
import { isExampleLike } from '../app/ops.js';
import { TYPES } from '../catalog.js';
import { Icon } from './icons.js';
import { BrandMark, openFromButton } from './widgets.jsx';
import { useThumbnails } from './use-thumbnails.js';
import './workspace.css';

export function StudioBar({ mobile }) {
  return (
    <header class="studio-bar">
      <button
        type="button"
        class="studio-brand"
        aria-label="룸꾸 소개 열기"
        onClick={openFromButton(store.openIntro)}
      >
        <BrandMark />
        <strong>룸꾸</strong>
      </button>
      <div class="studio-views" role="group" aria-label="보기 방식">
        {['2D', '3D'].map((label) => (
          <button
            key={label}
            data-view={label.toLowerCase()}
            aria-pressed={app.view.three === (label === '3D')}
            onClick={() => store.setThree(label === '3D')}
          >
            <Icon name={label === '3D' ? 'box' : 'layout-grid'} size={16} />
            {label}
          </button>
        ))}
        {!mobile && (
          <button
            type="button"
            id="walk-start"
            aria-label="1인칭으로 걷기"
            title="1인칭으로 시작해 3인칭으로 바꿀 수 있어요"
            onClick={() => store.startWalk()}
          >
            <Icon name="footprints" size={16} />
            걷기
          </button>
        )}
      </div>
      <div class="studio-commands">
        {!mobile && (
          <button
            type="button"
            class="studio-start studio-inspect"
            aria-haspopup="dialog"
            onClick={openFromButton(store.inspectLayout)}
          >
            <Icon name="ruler" size={17} />
            배치 점검
          </button>
        )}
        <button type="button" class="studio-start" onClick={openFromButton(store.openStart)}>
          <Icon name="layout-grid" size={17} />새 구조로 시작
        </button>
      </div>
    </header>
  );
}

const FURNITURE_IMAGES = new Set(['bed', 'chair', 'desk', 'dresser', 'shelf', 'wardrobe']);

export function WorkspaceDesk({ focusRequest, lastEvent }) {
  const { room, name, items } = app.state;
  // 미리 만든 사진이 없는 가구(소파 등)는 3D 미리보기 그림을 그려 쓴다. 아이콘만 남지 않게 한다.
  const thumbs = useThumbnails([
    ...new Set(
      items
        .slice(0, 4)
        .map((i) => i.type)
        .filter((t) => !FURNITURE_IMAGES.has(t)),
    ),
  ]);
  const example = isExampleLike(app.state);
  function open(kind, id) {
    if (id) store.selectRoomItem(id);
    focusRequest.current = { kind, id };
    store.openTool(kind);
  }
  return (
    <section class="thread desk-overview" aria-label="내 방 작업대">
      <div class="desk-room">
        {example && (
          <div class="desk-room-line">
            <span>예시 배치</span>
            <button class="link" onClick={() => store.send('빈 방으로 시작할래')}>
              빈 방으로 시작
            </button>
          </div>
        )}
        <h1>{name}</h1>
        <dl class="desk-measures">
          <div>
            <dt>가로 × 세로</dt>
            <dd>
              {room.w} × {room.d} m
            </dd>
          </div>
          <div>
            <dt>천장</dt>
            <dd>{room.h} m</dd>
          </div>
          <div>
            <dt>바닥 면적</dt>
            <dd>{Number((room.w * room.d).toFixed(2))} ㎡</dd>
          </div>
        </dl>
      </div>
      <div class="desk-actions">
        <button data-starter="catalog" class="desk-primary" onClick={() => open('catalog')}>
          <Icon name="plus" size={18} />
          가구 고르기
        </button>
        <button data-starter="room-size" onClick={() => open('room-size')}>
          <Icon name="ruler" size={17} />방 크기
        </button>
        <button data-starter="finishes" onClick={() => open('finishes')}>
          <Icon name="paint-roller" size={17} />
          <span>벽과 바닥</span>
        </button>
        {room.type === 'entry' && (
          <button onClick={() => open('entry-door')}>
            <Icon name="door-open" size={17} />
            현관문 설정
          </button>
        )}
      </div>
      <section class="desk-inventory" aria-label="배치한 가구">
        <header>
          <h2>
            이 방의 가구 <span>{items.length}</span>
          </h2>
          {!!items.length && (
            <button class="link" data-starter="items" onClick={() => open('items')}>
              전체 보기 <Icon name="arrow-right" size={15} />
            </button>
          )}
        </header>
        {items.length ? (
          <div class="desk-pieces">
            {items.slice(0, 4).map((item) => (
              <button
                key={item.id}
                onClick={() => open('items', item.id)}
                aria-label={item.name + ' 위치 조정'}
              >
                <span class="desk-piece-img">
                  {FURNITURE_IMAGES.has(item.type) ? (
                    <img alt="" src={'./housing-furniture/' + item.type + '.webp'} />
                  ) : thumbs?.get(item.type) ? (
                    <img alt="" src={thumbs.get(item.type)} />
                  ) : (
                    <Icon name={TYPES[item.type]?.icon || 'armchair'} />
                  )}
                </span>
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <p>아직 놓은 가구가 없어요.</p>
        )}
      </section>
      {lastEvent && (
        <p class="event" role="note">
          <span>{lastEvent.text}</span>
        </p>
      )}
    </section>
  );
}
