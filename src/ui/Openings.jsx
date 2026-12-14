import { useId, useMemo, useState } from 'preact/hooks';
import { Action, Field } from '../design/components.jsx';
import { openingScene, openingPose, openingLimit } from '../app/openings.js';
import './openings.css';

const points = (list) => list.map((p) => p.join(',')).join(' ');
const value = (n) => Math.round(n);
const DEFAULT_OPTIONS = {};

function Plan({ scene, target, pose, limit, blocked, options }) {
  const { room } = scene;
  const end = openingPose(target, 100, options);
  const extra =
    target.kind === 'drawer'
      ? end.polygon
      : [
          end.hinge,
          ...Array.from({ length: 13 }, (_, i) => openingPose(target, (i * 100) / 12, options).tip),
        ];
  const left = Math.min(room.bounds.left, ...extra.map((p) => p[0])) - 0.22;
  const top = Math.min(room.bounds.top, ...extra.map((p) => p[1])) - 0.22;
  const right = Math.max(room.bounds.right, ...extra.map((p) => p[0])) + 0.22;
  const bottom = Math.max(room.bounds.bottom, ...extra.map((p) => p[1])) + 0.22;
  const textSize = Math.max(right - left, bottom - top) * 0.04;
  let arc;
  if (end.hinge) {
    const start = [
      end.hinge[0] + end.along[0] * end.width,
      end.hinge[1] + end.along[1] * end.width,
    ];
    const sweep = end.along[0] * end.leaf[1] - end.along[1] * end.leaf[0] > 0 ? 1 : 0;
    arc = `M ${start} A ${end.width} ${end.width} 0 0 ${sweep} ${end.tip}`;
  }
  const obstacle = limit?.obstacle;
  return (
    <figure class="opening-plan">
      <svg
        viewBox={`${left} ${top} ${right - left} ${bottom - top}`}
        role="img"
        aria-label={`${room.name} 평면도, ${target.name} ${value(pose.amount)}${target.unit} 열림${blocked ? `, ${obstacle.name} 앞에서 멈춤` : ''}`}
      >
        {scene.rooms.map((r) => (
          <rect
            key={r.roomId}
            x={r.bounds.left}
            y={r.bounds.top}
            width={r.room.w}
            height={r.room.d}
            class={r.roomId === room.roomId ? 'opening-floor is-current' : 'opening-floor'}
          />
        ))}
        {scene.items.map((entry) => (
          <g key={entry.id}>
            <polygon
              points={points(entry.polygon)}
              class={`opening-furniture${entry.id === target.item?.id ? ' is-selected' : ''}${blocked && entry.id === obstacle?.id ? ' is-obstacle' : ''}`}
            >
              <title>{entry.name}</title>
            </polygon>
            {entry.roomId === room.roomId && (
              <text
                x={entry.polygon.reduce((n, p) => n + p[0], 0) / 4}
                y={entry.polygon.reduce((n, p) => n + p[1], 0) / 4}
                font-size={textSize}
                class="opening-item-label"
              >
                {entry.name.length > 11 ? `${entry.name.slice(0, 10)}…` : entry.name}
              </text>
            )}
          </g>
        ))}
        {scene.walls.map((wall, i) => (
          <line
            key={i}
            x1={wall.segment[0][0]}
            y1={wall.segment[0][1]}
            x2={wall.segment[1][0]}
            y2={wall.segment[1][1]}
            class="opening-wall"
          />
        ))}
        {arc && <path d={arc} class="opening-sweep" />}
        {pose.polygon ? (
          <polygon
            points={points(pose.polygon)}
            data-opening-pose="drawer"
            class={`opening-moving${blocked ? ' is-blocked' : ''}`}
          />
        ) : (
          <g>
            <line
              x1={pose.hinge[0]}
              y1={pose.hinge[1]}
              x2={pose.tip[0]}
              y2={pose.tip[1]}
              data-opening-pose="door"
              class={`opening-moving opening-leaf${blocked ? ' is-blocked' : ''}`}
            />
            <circle cx={pose.hinge[0]} cy={pose.hinge[1]} r="0.035" class="opening-hinge" />
          </g>
        )}
      </svg>
      <figcaption>
        <span class="opening-key" />
        {target.kind === 'drawer' ? '열리는 서랍' : '열리는 문짝'}
        {blocked && <span class="opening-stop">부딪힘 앞에서 멈춤</span>}
      </figcaption>
    </figure>
  );
}

export function Openings({ state, roomId }) {
  const id = useId();
  const sceneKey = JSON.stringify([
    state.roomId,
    state.room,
    state.items,
    state.otherRooms,
    state.floorplan,
  ]);
  const scene = useMemo(() => openingScene(state, roomId), [sceneKey, roomId]);
  const [selected, setSelected] = useState('');
  const [progress, setProgress] = useState(100);
  const [settings, setSettings] = useState({});
  const target = scene.targets.find((t) => t.id === selected) || scene.targets[0];
  const options = settings[target?.id] || DEFAULT_OPTIONS;
  const limit = useMemo(
    () => target && openingLimit(scene, target, options),
    [scene, target, options],
  );
  if (!scene.room) return <p class="opening-empty">공간을 고르면 문과 서랍을 열어 볼 수 있어요.</p>;
  if (!target)
    return (
      <div class="opening-empty">
        <strong>열어 볼 문이나 수납 가구가 없어요</strong>
        <p>문이 있는 공간을 고르거나 옷장·서랍장 같은 가구를 놓은 뒤 확인해 주세요.</p>
      </div>
    );
  const blocked = !!limit && progress >= limit.progress;
  const actual = blocked ? limit.safeProgress : progress;
  const pose = openingPose(target, actual, options);
  const update = (patch) => setSettings({ ...settings, [target.id]: { ...options, ...patch } });
  const isDrawer = target.kind === 'drawer';
  const amount = value((progress * target.max) / 100);
  const message = limit
    ? limit.progress === 0
      ? `닫힌 상태에서 ${limit.obstacle.name}과 겹쳐요. 가구 앞쪽 방향과 배치를 확인해 주세요.`
      : `약 ${value(limit.amount)}${target.unit}에서 ${limit.obstacle.name}에 닿아요.`
    : `${isDrawer ? `${value(target.max)}cm까지` : '90°까지'} 열리는 경로에 겹침이 없어요.`;
  return (
    <div class="openings-check" data-opening-check>
      <Plan
        scene={scene}
        target={target}
        pose={pose}
        limit={limit}
        blocked={blocked}
        options={options}
      />
      <div class="opening-controls">
        <Field label="열어 볼 대상">
          {({ id }) => (
            <select
              id={id}
              value={target.id}
              onChange={(e) => {
                setSelected(e.currentTarget.value);
                setProgress(100);
              }}
            >
              {scene.targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ·{' '}
                  {t.kind === 'drawer' ? '서랍' : t.kind === 'hinged' ? '수납 문' : '방문'}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div class="opening-slider">
          <label for={`${id}-progress`}>
            열림 목표{' '}
            <strong>
              {amount}
              {target.unit}
            </strong>
          </label>
          <input
            id={`${id}-progress`}
            type="range"
            min="0"
            max="100"
            step="1"
            value={progress}
            aria-label="열림 정도"
            aria-valuetext={`${amount}${isDrawer ? '센티미터' : '도'}${blocked ? `, ${value(pose.amount)}${isDrawer ? '센티미터' : '도'}에서 멈춤` : ''}`}
            onInput={(e) => setProgress(Number(e.currentTarget.value))}
          />
          <div class="opening-range-labels">
            <span>닫힘</span>
            <span>
              {value(target.max)}
              {target.unit}
            </span>
          </div>
          <div class="opening-actions">
            <Action variant="secondary" onClick={() => setProgress(0)}>
              닫아 보기
            </Action>
            <Action variant="secondary" onClick={() => setProgress(100)}>
              끝까지 열기
            </Action>
          </div>
        </div>
        <div
          class={`opening-result${blocked ? ' is-blocked' : ''}`}
          role="status"
          aria-live="polite"
        >
          <strong>
            {blocked
              ? `약 ${value(pose.amount)}${target.unit}에서 멈췄어요`
              : `${value(pose.amount)}${target.unit} 열림`}
          </strong>
          <p>{message}</p>
        </div>
        <details class="opening-assumptions">
          <summary>열림 가정과 계산 범위</summary>
          {target.kind === 'hinged' && (
            <>
              {target.panels > 1 && (
                <Field label="열어 볼 문짝">
                  {({ id }) => (
                    <select
                      id={id}
                      value={options.panel || 0}
                      onChange={(e) => update({ panel: Number(e.currentTarget.value) })}
                    >
                      {Array.from({ length: target.panels }, (_, i) => (
                        <option value={i} key={i}>
                          {i + 1}번째 문짝
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field label="경첩 위치">
                {({ id }) => (
                  <select
                    id={id}
                    value={options.hinge || 'left'}
                    onChange={(e) => update({ hinge: e.currentTarget.value })}
                  >
                    <option value="left">가구를 마주 봤을 때 왼쪽</option>
                    <option value="right">가구를 마주 봤을 때 오른쪽</option>
                  </select>
                )}
              </Field>
            </>
          )}
          {target.kind === 'door' && (
            <label class="opening-reverse">
              <input
                type="checkbox"
                checked={!!options.reverse}
                onChange={(e) => update({ reverse: e.currentTarget.checked })}
              />
              반대 방향으로 열기 가정
            </label>
          )}
          <p>
            {isDrawer
              ? `서랍 이동은 가구 깊이의 80%(${value(target.max)}cm)로 가정해요.`
              : target.kind === 'hinged'
                ? `문 ${target.panels}짝 중 한 짝, 폭 ${value(target.leafWidth * 100)}cm로 가정해요. 가구 앞쪽으로 열어요.`
                : '현재 도면의 문 폭과 여는 방향을 따라요. 경첩은 도면의 한쪽 끝에 둬요.'}
          </p>
          <p>
            회전한 가구의 바닥 윤곽과 벽을 따라 4mm 이하 간격으로 계산한 어림값이에요. 문짝
            두께·손잡이·높이 차이와 경첩·문끝 각 1cm는 생략하고 높이 5cm 미만 소품은 빼요.
          </p>
          <p>
            여러 문을 동시에 여는 상황은 검사하지 않아요. 배치에는 저장하지 않아요. 실제 제품의 열림
            치수를 확인해 주세요.
          </p>
        </details>
      </div>
    </div>
  );
}
