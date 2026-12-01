import { useEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { planGeometry } from '../app/housing-plans.js';
import { horizontalClearances, housingRoom, placementIssue } from '../app/housing-layout.js';

function Box({ box, ...props }) {
  return <rect x={box.x} y={box.y} width={box.w} height={box.d} {...props} />;
}

function Structure({ plan, zoomed, furnished }) {
  const {
    width: w,
    depth: d,
    bathStart: bx,
    bathEnd: by,
    entryX: ex,
    entryWidth: ew,
    kitchenTop: ky,
    balconyX: ax,
  } = plan;
  const { living, kitchen, builtIn, balconyY: ay, passage } = planGeometry(plan);
  const outline = `M ${ex - 10} 0 H ${w} V ${d} H 0 V ${ky} H ${ex - 10} Z`;
  const doorY = builtIn ? by - 26 : ky + 87;
  const entryCabinetWidth = 47;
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
      <Box box={living} fill="url(#hp-wood)" />
      <rect x="2" y={ay} width={w - 4} height={d - ay} fill="url(#hp-tile)" />
      <rect x={ex - 8} y="2" width={ew + 10} height={ky} fill="url(#hp-tile)" />
      <rect x={bx} y="2" width={w - bx - 2} height={by} fill="url(#hp-tile)" />
      <rect
        x={bx + entryCabinetWidth}
        y="2"
        width={w - bx - entryCabinetWidth - 2}
        height={builtIn ? 82 : 72}
        fill="url(#hp-hatch)"
      />
      <rect
        x={bx}
        y="4"
        width={entryCabinetWidth}
        height={ky - 4}
        fill="#e3dfd3"
        stroke="#77796c"
        stroke-width="3"
      />

      <Box box={kitchen} fill="#e7e5db" stroke="#949287" stroke-width="2" />
      <rect
        x={kitchen.x + 9}
        y={kitchen.y + 57}
        width={kitchen.w - 18}
        height="46"
        rx="7"
        class="hp-porcelain"
      />
      <g fill="none" stroke="#797b70" stroke-width="3">
        <circle cx={kitchen.x + 30} cy={kitchen.y + 24} r="12" />
        <circle cx={kitchen.x + 45} cy={kitchen.y + 40} r="6" />
      </g>
      <rect x={w - 52} y={by - 69} width="34" height="41" rx="15" class="hp-porcelain" />
      <rect x={w - 52} y={by - 77} width="34" height="13" rx="2" class="hp-porcelain" />
      <rect x={w - 70} y={by > 300 ? 95 : 102} width="48" height="28" rx="8" class="hp-porcelain" />
      {builtIn && <Box box={builtIn} fill="url(#hp-hatch)" stroke="#918a79" stroke-width="2" />}
      <Box
        box={passage}
        fill="#fff"
        fill-opacity=".23"
        stroke="#9e9a88"
        stroke-width="1.6"
        stroke-dasharray="5 4"
      />
      <path d={outline} fill="none" stroke="#41413a" stroke-width="12" stroke-linejoin="miter" />
      <path
        d={`M ${bx + entryCabinetWidth} 0 V ${ky} H ${bx} V ${doorY - 65} M ${bx} ${doorY} V ${by} H ${w} M 0 ${ay} H ${ax} M ${ax + 145} ${ay} H ${w}`}
        class="hp-wall"
      />
      <path
        d={`M ${bx} ${doorY} l 61 -19 M ${bx + 61} ${doorY - 19} A 64 64 0 0 0 ${bx} ${doorY - 65}`}
        class="hp-opening"
      />
      <path d={`M ${ex + 8} 0 h ${ew - 18}`} stroke="#e7e9df" stroke-width="13" />
      <path
        d={`M ${ex + ew - 10} 0 l -8 -49 M ${ex + ew - 18} -49 Q ${ex + 36} -45 ${ex + 8} 0`}
        class="hp-opening"
      />
      {[ay, d].map((y) => (
        <g key={y}>
          <rect
            x={ax}
            y={y - 5}
            width="145"
            height="10"
            fill="#e2efeb"
            stroke="#69756d"
            stroke-width="2"
          />
          <path d={`M ${ax + 2} ${y + 1} h 72 v -3 h 69`} class="hp-opening" />
        </g>
      ))}
      <g class="hp-room-label">
        {[
          [ex + ew / 2, ky * 0.63, '현관'],
          [(w + bx) / 2 - 8, by * 0.68, '욕실'],
          [(kitchen.x + kitchen.w + bx) / 2, ky + 67, '주방'],
          [w * 0.56, (by + ay) / 2 + 13, '거실·침실'],
          [w * 0.5, ay + 80, '발코니'],
        ]
          .filter(([, , name]) => (name === '거실·침실' ? !furnished : !zoomed))
          .map(([x, y, name]) => (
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

export function HousingPlan({ plan, items, selected, zoomed, onSelect, onMove, onMessage }) {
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
              invalid={issue && preview.id === item.id}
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
