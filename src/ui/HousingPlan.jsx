import { useEffect, useRef, useState } from 'preact/hooks';
import { TYPES } from '../catalog.js';
import { planGeometry } from '../app/housing-plans.js';
import { housingRoom, placementIssue } from '../app/housing-layout.js';

function Box({ box, ...props }) {
  return <rect x={box.x} y={box.y} width={box.w} height={box.d} {...props} />;
}

function Structure({ plan }) {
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
  const { kitchen, builtIn, balconyY: ay, passage } = planGeometry(plan);
  const outline = `M ${ex - 10} 0 H ${w} V ${d} H 0 V ${ky} H ${ex - 10} Z`;
  const doorY = builtIn ? by - 26 : ky + 87;
  const entryCabinetWidth = 47;
  return (
    <g aria-hidden="true">
      <path d={outline} fill="url(#hp-wood)" />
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
        <text x={ex + ew / 2} y={ky * 0.63}>
          현관
        </text>
        <text x={(w + bx) / 2 - 8} y={by * 0.68}>
          욕실
        </text>
        <text x={(kitchen.x + kitchen.w + bx) / 2} y={ky + 67}>
          주방
        </text>
        <text x={w * 0.55} y={(by + ay) / 2 + 13}>
          거실·침실
        </text>
        <text x={w * 0.5} y={ay + 86}>
          발코니
        </text>
      </g>
      <g class="hp-measure">
        <path
          d={`M 0 ${d + 33} H ${w} M 0 ${d + 26} v 14 M ${w} ${d + 26} v 14 M ${w + 37} 0 V ${d} M ${w + 30} 0 h 14 M ${w + 30} ${d} h 14`}
        />
        <text x={w / 2} y={d + 63}>
          {w.toLocaleString()} cm
        </text>
        <text transform={`translate(${w + 64} ${d / 2}) rotate(90)`}>{d.toLocaleString()} cm</text>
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
      tabIndex="0"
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
          transform={`rotate(${item.angle})`}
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

export function HousingPlan({ plan, items, selected, onSelect, onMove, onMessage }) {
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
      svg.current.getScreenCTM().inverse(),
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
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (!delta) return;
    event.preventDefault();
    onSelect(item.id);
    const step = event.shiftKey ? 0.25 : 0.05;
    onMove({ ...item, x: item.x + delta[0] * step, z: item.z + delta[1] * step });
  }
  const issue = preview && placementIssue(plan, items, preview);
  return (
    <div class="hp-drawing">
      <svg
        ref={svg}
        role="group"
        aria-label={plan.type + ' 가구 배치 평면도'}
        viewBox={`-65 -64 ${plan.width + 155} ${plan.depth + 143}`}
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
            <rect width="80" height="112" fill="#e9dfc9" />
            <path
              d="M 0 0 V 112 M 40 0 V 112 M 0 23 H 40 M 40 79 H 80"
              stroke="#cbbfa7"
              stroke-width="1.1"
            />
          </pattern>
          <pattern id="hp-tile" width="25" height="25" patternUnits="userSpaceOnUse">
            <rect width="25" height="25" fill="#dce2da" />
            <path d="M 0 25 V 0 H 25" fill="none" stroke="#f4f5ec" stroke-width="1.7" />
          </pattern>
          <pattern id="hp-hatch" width="9" height="9" patternUnits="userSpaceOnUse">
            <rect width="9" height="9" fill="#dfdacb" />
            <path d="M -1 1 l 2 -2 M 0 9 l 9 -9 M 8 10 l 2 -2" stroke="#c2bcac" stroke-width="1" />
          </pattern>
        </defs>
        <Structure plan={plan} />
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
      </svg>
      {issue && <span class="hp-drag-hint">{issue}</span>}
    </div>
  );
}
