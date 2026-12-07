import { useEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { planGeometry } from '../app/housing-plans.js';
import { polylinePath, doorPath } from '../app/housing-plan-schema.js';
import { horizontalClearances, housingRoom, placementIssue } from '../app/housing-layout.js';

function Box({ box, ...props }) {
  return <rect x={box.x} y={box.y} width={box.w} height={box.d} {...props} />;
}

function Structure({ plan, zoomed, furnished }) {
  const s = plan.structure;
  const outline = polylinePath(s.outline, true);
  return (
    <g aria-hidden="true">
      <path
        d={outline}
        fill="#a69c87"
        stroke="#a69c87"
        stroke-width="15"
        transform="translate(-5 5)"
      />
      <path d={outline} fill="#eee5d5" />
      {s.floors.map((v) => (
        <Box key={v.id} box={v.box} fill={`url(#hp-${v.finish})`} />
      ))}
      {s.fixed.map((v) => (
        <Box
          key={v.id}
          box={v.box}
          fill={
            v.material === 'hatch'
              ? 'url(#hp-hatch)'
              : v.material === 'cabinet'
                ? '#e3dfd3'
                : '#e7e5db'
          }
          stroke={
            v.material === 'equipment'
              ? '#949287'
              : v.material === 'cabinet'
                ? '#77796c'
                : v.border
                  ? '#918a79'
                  : undefined
          }
          stroke-width={v.material === 'cabinet' ? 3 : 2}
        />
      ))}
      {s.symbols.map((v, i) =>
        v.kind === 'hob' ? (
          <circle key={i} cx={v.x} cy={v.y} r={v.r} fill="none" stroke="#797b70" stroke-width="3" />
        ) : (
          <Box key={i} box={v.box} rx={v.radius} class="hp-porcelain" />
        ),
      )}
      {s.clearances.map((v) => (
        <Box
          key={v.id}
          box={v.box}
          fill="#fff"
          fill-opacity=".23"
          stroke="#9e9a88"
          stroke-width="1.6"
          stroke-dasharray="5 4"
        />
      ))}
      <path d={outline} fill="none" stroke="#41413a" stroke-width="12" stroke-linejoin="miter" />
      {s.walls.map((points, i) => (
        <path key={i} d={polylinePath(points)} class="hp-wall" />
      ))}
      {s.doors.map((door) => (
        <g key={door.id}>
          {door.gap && (
            <path
              d={polylinePath([door.gap.from, door.gap.to])}
              stroke="#e7e9df"
              stroke-width={door.gap.width}
            />
          )}
          <path d={doorPath(door)} class="hp-opening" />
        </g>
      ))}
      {s.windows.map(({ id, x, y, w }) => (
        <g key={id}>
          <rect
            x={x}
            y={y - 5}
            width={w}
            height="10"
            fill="#e2efeb"
            stroke="#69756d"
            stroke-width="2"
          />
          <path
            d={`M ${x + 2} ${y + 1} h ${w / 2 - 0.5} v -3 h ${w / 2 - 3.5}`}
            class="hp-opening"
          />
        </g>
      ))}
      <g class="hp-room-label">
        {s.labels
          .filter((v) => (v.placement ? !furnished : !zoomed))
          .map(({ name, x, y }) => (
            <text
              key={name}
              transform={`translate(${x} ${y}) rotate(90)`}
              dominant-baseline="central"
            >
              {name}
            </text>
          ))}
      </g>
    </g>
  );
}

function Furniture({ item, origin, selected, invalid, onDown, onKey, onSelect }) {
  const [width, , depth] = item.dims;
  return (
    <g
      class="hp-item"
      data-furniture={item.type}
      role="button"
      tabindex="0"
      aria-label={`${TYPES[item.type].name} ${width} × ${depth}cm`}
      aria-pressed={selected}
      transform={`translate(${origin.x + item.x * 100} ${origin.y + item.z * 100}) rotate(${-item.angle})`}
      onPointerDown={onDown}
      onKeyDown={onKey}
      onClick={onSelect}
    >
      <rect
        x={-width / 2}
        y={-depth / 2}
        width={width}
        height={depth}
        rx="3"
        fill={item.color}
        stroke="#615f50"
        stroke-width="2.5"
      />
      {item.type === 'bed' && (
        <g fill="#fff9e9" stroke="#8a897a" stroke-width="1.5">
          <rect
            x={-width * 0.4}
            y={-depth * 0.45}
            width={width * 0.8}
            height={depth * 0.16}
            rx="5"
          />
          <path d={`M ${-width / 2} ${-depth * 0.17} h ${width}`} />
        </g>
      )}
      {item.type !== 'bed' && (
        <path
          d={`M ${-width * 0.42} ${depth * 0.36} h ${width * 0.84}`}
          stroke="#726f61"
          fill="none"
          stroke-width="2"
        />
      )}
      {Math.min(width, depth) >= 38 && (
        <text
          class="hp-furniture-name"
          transform={`rotate(${item.angle + 90})`}
          y="4"
          font-size={Math.min(19, Math.min(width, depth) * 0.31)}
        >
          {TYPES[item.type].name}
        </text>
      )}
      {(selected || invalid) && (
        <rect
          x={-width / 2 - 3}
          y={-depth / 2 - 3}
          width={width + 6}
          height={depth + 6}
          rx="3"
          fill="none"
          stroke={invalid ? '#aa402a' : '#996c10'}
          stroke-width="4"
          stroke-dasharray={invalid ? '8 4' : undefined}
        />
      )}
    </g>
  );
}

function Dimensions({ plan }) {
  const { width: w, depth: d } = plan;
  return (
    <g class="hp-measure" aria-hidden="true">
      <path
        d={`M 0 -25 H ${d} M 0 -30 v 10 M ${d} -30 v 10 M ${d + 24} 0 V ${w} M ${d + 19} 0 h 10 M ${d + 19} ${w} h 10`}
      />
      <text x={d / 2} y="-32">
        {d} cm
      </text>
      <text transform={`translate(${d + 42} ${w / 2}) rotate(-90)`}>{w} cm</text>
    </g>
  );
}

function GapLines({ plan, items, item }) {
  const { origin } = housingRoom(plan);
  return (
    <g class="hp-gaps" aria-hidden="true">
      {horizontalClearances(plan, items, item).map(({ from, to, cross, cm }, index) => {
        if (!cm) return null;
        const a = origin.y + from * 100;
        const b = origin.y + to * 100;
        const y = plan.width - origin.x - cross * 100;
        return (
          <g key={index}>
            <path d={`M ${a} ${y} H ${b} M ${a} ${y - 4} v 8 M ${b} ${y - 4} v 8`} />
            {cm > 46 && (
              <text x={(a + b) / 2} y={y - 7}>
                {cm} cm
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

// flagged: 통로를 막은 채 불러온 가구 ID. 끌기 중 오류와 같은 점선으로 표시한다.
export function HousingPlan({
  plan,
  items,
  selected,
  zoomed,
  flagged = [],
  onSelect,
  onMove,
  onMessage,
}) {
  const world = useRef(null);
  const svg = useRef(null);
  const gesture = useRef(null);
  const [preview, setPreview] = useState(null);
  // 일부 모바일 브라우저는 SVG 그룹의 touch-action을 무시하고 드래그를 스크롤로 전환한다.
  // 빈 도면을 쓸어 넘길 수 있도록 실제 가구 위에서 시작한 제스처만 잡는다.
  useEffect(() => {
    const drawing = svg.current;
    const start = (event) => {
      if (event.target.closest?.('[data-furniture]') && event.cancelable) event.preventDefault();
    };
    drawing.addEventListener('touchstart', start, { passive: false });
    return () => drawing.removeEventListener('touchstart', start);
  }, []);
  const { origin } = housingRoom(plan);
  const point = (event) =>
    new DOMPoint(event.clientX, event.clientY).matrixTransform(
      world.current.getScreenCTM().inverse(),
    );
  function begin(event, item) {
    if (event.button !== 0 || gesture.current) return;
    onSelect(item.id);
    gesture.current = { item, point: point(event), id: event.pointerId };
    svg.current.setPointerCapture(event.pointerId);
  }
  function candidate(event) {
    const start = gesture.current,
      now = point(event);
    return {
      ...start.item,
      x: start.item.x + Math.round(now.x - start.point.x) / 100,
      z: start.item.z + Math.round(now.y - start.point.y) / 100,
    };
  }
  function finish(event, commit) {
    if (!gesture.current || gesture.current.id !== event.pointerId) return;
    const next = commit ? candidate(event) : null;
    const previous = gesture.current.item;
    gesture.current = null;
    setPreview(null);
    if (next && (next.x !== previous.x || next.z !== previous.z)) onMove(next);
  }
  function key(event, item) {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onSelect(item.id);
      return;
    }
    const delta = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[
      event.key
    ];
    if (!delta) return;
    event.preventDefault();
    onSelect(item.id);
    const step = event.shiftKey ? 0.25 : 0.05;
    onMove({ ...item, x: item.x + delta[0] * step, z: item.z + delta[1] * step });
  }
  const issue = preview && placementIssue(plan, items, preview);
  const shownItem = preview || items.find((i) => i.id === selected);
  const { living } = planGeometry(plan);
  const viewBox = zoomed
    ? [living.y - 34, plan.width - living.x - living.w - 31, living.d + 68, living.w + 62]
    : [-70, -60, plan.depth + 145, plan.width + 105];
  return (
    <div class="hp-drawing">
      <svg
        ref={svg}
        role="group"
        aria-label={plan.type + ' 가구 배치 평면도'}
        viewBox={viewBox.join(' ')}
        onPointerMove={(e) => {
          if (gesture.current?.id === e.pointerId) setPreview(candidate(e));
        }}
        onPointerUp={(e) => finish(e, true)}
        onPointerCancel={(e) => finish(e, false)}
        onLostPointerCapture={(e) => finish(e, false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && gesture.current) {
            gesture.current = null;
            setPreview(null);
            onMessage('이동을 취소했어요.');
          }
        }}
      >
        <defs>
          <pattern id="hp-wood" width="80" height="112" patternUnits="userSpaceOnUse">
            <rect width="80" height="112" fill="#e8d3af" />
            <path
              d="M 0 0 V 112 M 40 0 V 112 M 0 23 H 40 M 40 79 H 80"
              stroke="#c1a781"
              stroke-width="1.1"
            />
          </pattern>
          <pattern id="hp-tile" width="25" height="25" patternUnits="userSpaceOnUse">
            <rect width="25" height="25" fill="#cbd7cc" />
            <path d="M 0 25 V 0 H 25" fill="none" stroke="#f4f5ec" stroke-width="1.7" />
          </pattern>
          <pattern id="hp-hatch" width="9" height="9" patternUnits="userSpaceOnUse">
            <rect width="9" height="9" fill="#dfdacb" />
            <path d="M -1 1 l 2 -2 M 0 9 l 9 -9 M 8 10 l 2 -2" stroke="#c2bcac" stroke-width="1" />
          </pattern>
        </defs>
        {!zoomed && <Dimensions plan={plan} />}
        <g ref={world} transform={`translate(0 ${plan.width}) rotate(-90)`}>
          <Structure plan={plan} zoomed={zoomed} furnished={items.length > 0} />
          {items.map((item) => (
            <Furniture
              key={item.id}
              item={preview?.id === item.id ? preview : item}
              origin={origin}
              selected={item.id === selected}
              invalid={(issue && preview.id === item.id) || (!preview && flagged.includes(item.id))}
              onDown={(e) => begin(e, item)}
              onKey={(e) => key(e, item)}
              onSelect={() => onSelect(item.id)}
            />
          ))}
        </g>
        {shownItem && !issue && <GapLines plan={plan} items={items} item={shownItem} />}
      </svg>
      {issue && <span class="hp-drag-hint">{issue}</span>}
    </div>
  );
}
