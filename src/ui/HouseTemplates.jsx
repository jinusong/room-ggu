import { useState } from 'preact/hooks';
import { HOUSE_TEMPLATES } from '../app/house-templates.js';
import { Action, Notice } from '../design/components.jsx';
import { app, applyHouseTemplate, openTool } from '../app/store.js';
import { spaces } from '../data.js';
import './house-templates.css';

function PlanPreview({ template }) {
  const rs = template.rooms;
  const w = Math.max(...rs.map((r) => r.x + r.w));
  const d = Math.max(...rs.map((r) => r.z + r.d));
  return (
    <svg
      class="ht-plan"
      viewBox={`-0.15 -0.15 ${w + 0.3} ${d + 0.3}`}
      role="img"
      aria-label={`${template.area}㎡급 가정 구조, ${rs.length}개 공간`}
    >
      {rs.map((r) => (
        <g key={r.name}>
          <rect
            x={r.x}
            y={r.z}
            width={r.w}
            height={r.d}
            class={['bathroom', 'entry'].includes(r.type) ? 'ht-bath' : ''}
          />
          <text
            x={r.x + r.w / 2}
            y={r.z + r.d / 2}
            fontSize={Math.max(w, d) * 0.06}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {r.name}
          </text>
        </g>
      ))}
      {rs
        .filter((r) => r.type === 'entry')
        .map((r) => (
          <line
            key={`outside-${r.name}`}
            class="ht-door"
            x1={r.x + r.w / 2 - 0.4}
            x2={r.x + r.w / 2 + 0.4}
            y1={r.z + r.d}
            y2={r.z + r.d}
          />
        ))}
      {template.links.map(([a, b]) => {
        const A = rs[a],
          B = rs[b];
        const vertical = Math.abs(A.x + A.w - B.x) < 0.001 || Math.abs(B.x + B.w - A.x) < 0.001;
        const center = vertical
          ? (Math.max(A.z, B.z) + Math.min(A.z + A.d, B.z + B.d)) / 2
          : (Math.max(A.x, B.x) + Math.min(A.x + A.w, B.x + B.w)) / 2;
        const edge = vertical ? Math.max(A.x, B.x) : Math.max(A.z, B.z);
        return (
          <line
            key={`${a}-${b}`}
            class="ht-door"
            x1={vertical ? edge : center - 0.4}
            x2={vertical ? edge : center + 0.4}
            y1={vertical ? center - 0.4 : edge}
            y2={vertical ? center + 0.4 : edge}
          />
        );
      })}
    </svg>
  );
}

export function HouseTemplates() {
  const [id, setId] = useState(null);
  const [error, setError] = useState('');
  const [appliedState, setAppliedState] = useState('');
  const applied = appliedState === JSON.stringify(app.state);
  const t = HOUSE_TEMPLATES.find((v) => v.id === id);
  const current = spaces(app.state);
  const items = current.reduce((n, r) => n + r.items.length, 0);
  return (
    <section class="house-templates" aria-label="집 크기 템플릿">
      <header>
        <h3>집 크기 템플릿</h3>
        <p>행복주택 면적대를 참고한 배치 연습용 {HOUSE_TEMPLATES.length}종</p>
      </header>
      <p class="ht-note">
        실제 단지 도면과 달라요. 벽 두께·발코니를 생략하고, 방 바닥 면적의 합을 16~44㎡로
        가정했어요.
      </p>
      <div class="ht-options" role="group" aria-label="연습할 집 크기">
        {HOUSE_TEMPLATES.map((v) => (
          <button
            type="button"
            key={v.id}
            aria-pressed={id === v.id}
            onClick={() => {
              setId(v.id);
              setError('');
              setAppliedState('');
            }}
          >
            <strong>
              {v.area}
              <span>㎡급</span>
            </strong>
            <small>{v.label}</small>
          </button>
        ))}
      </div>
      {!t ? (
        <p class="ht-empty">
          크기를 고르면 구조와 방별 치수를 먼저 보여드려요. 선택만으로 현재 배치가 바뀌지는 않아요.
        </p>
      ) : (
        <>
          <div class="ht-preview">
            <PlanPreview template={t} />
            <p>파란 점선은 폭 80cm의 문 초안이에요. 현관 아래쪽 문은 집 밖으로 이어져요.</p>
          </div>
          <h4>
            {t.area}㎡급 · {t.label}
          </h4>
          <ul class="ht-rooms">
            {t.rooms.map((r) => (
              <li key={r.name}>
                <span>{r.name}</span>
                <span>
                  {r.w} × {r.d}m
                </span>
              </li>
            ))}
          </ul>
          <p class="ht-note">
            천장 높이는 2.4m로 가정했어요. 가구 없이 시작하며 방 크기·위치·문을 자유롭게 고칠 수
            있어요.
          </p>
          {error && (
            <Notice role="alert" tone="danger">
              {error}
            </Notice>
          )}
          {applied ? (
            <Notice role="status">
              적용했어요. 실행 취소 한 번으로 이전 배치를 되돌려요.
              <Action variant="quiet" onClick={() => openTool('catalog')}>
                가구 고르기
              </Action>
              <Action variant="quiet" onClick={() => openTool('floorplan')}>
                방과 문 수정
              </Action>
            </Notice>
          ) : (
            <div class="ht-apply">
              <p>
                적용하면 현재 공간 {current.length}개와 가구 {items}개를 바꿔요. 실행 취소로
                복구해요.
              </p>
              <Action
                onClick={() => {
                  const e = applyHouseTemplate(t.id);
                  setError(e || '');
                  setAppliedState(e ? '' : JSON.stringify(app.state));
                }}
              >
                {t.area}㎡급으로 현재 배치 바꾸기
              </Action>
            </div>
          )}
        </>
      )}
    </section>
  );
}
