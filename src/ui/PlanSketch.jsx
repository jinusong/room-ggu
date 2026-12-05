import { polylinePath, doorPath } from '../app/housing-plan-schema.js';
export function PlanSketch({ plan, maxW, maxD, items = [] }) {
  return (
    <svg viewBox={`-18 -18 ${maxW + 36} ${maxD + 36}`} aria-hidden="true">
      <path
        d={polylinePath(plan.structure.outline, true)}
        fill="var(--rg-surface)"
        stroke="var(--rg-text-muted)"
        stroke-width="6"
      />
      {plan.structure.fixed.map(({ id, box }) => (
        <rect
          key={id}
          x={box.x}
          y={box.y}
          width={box.w}
          height={box.d}
          fill="var(--rg-border)"
          stroke="var(--rg-control-border)"
          stroke-width="3"
        />
      ))}
      {plan.structure.walls.map((points, index) => (
        <path
          key={index}
          d={polylinePath(points)}
          fill="none"
          stroke="var(--rg-text-muted)"
          stroke-width="6"
        />
      ))}
      {plan.structure.doors.map((door) => (
        <path
          key={door.id}
          d={doorPath(door)}
          fill="none"
          stroke="var(--rg-text-muted)"
          stroke-width="3"
        />
      ))}
      <rect
        x={plan.structure.placement.x}
        y={plan.structure.placement.y}
        width={plan.structure.placement.w}
        height={plan.structure.placement.d}
        stroke="var(--rg-action)"
        stroke-dasharray="12 9"
        stroke-width="5"
        fill="var(--rg-action-soft)"
      />
      {items.map((item) => {
        const { x, y, w, d } = plan.structure.placement;
        const cx = x + w / 2 + item.x * 100,
          cy = y + d / 2 + item.z * 100;
        const [width, , depth] = item.dims;
        return (
          <g key={item.id} data-trial-item={item.type}>
            <g transform={`rotate(${-item.angle} ${cx} ${cy})`}>
              <rect
                x={cx - width / 2}
                y={cy - depth / 2}
                width={width}
                height={depth}
                fill={item.type === 'bed' ? 'var(--rg-measure)' : 'var(--rg-action)'}
                stroke={item.type === 'bed' ? 'var(--rg-measure-border)' : 'var(--rg-action)'}
                stroke-width="3"
              />
              {item.type === 'bed' && Math.min(width, depth) >= 38 && (
                <rect
                  x={cx - width * 0.32}
                  y={cy - depth * 0.44}
                  width={width * 0.64}
                  height={depth * 0.16}
                  rx="4"
                  fill="var(--rg-surface)"
                  stroke="var(--rg-measure-border)"
                  stroke-width="2"
                />
              )}
            </g>
            {Math.min(width, depth) >= 56 && (
              <text
                x={cx}
                y={cy}
                dominant-baseline="central"
                text-anchor="middle"
                font-size={Math.min(38, width * 0.4, depth * 0.4)}
                font-weight="650"
                fill={item.type === 'bed' ? 'var(--rg-measure-text)' : 'var(--rg-action-text)'}
              >
                {item.type === 'bed' ? '침대' : '책상'}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
