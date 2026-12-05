import { useRef, useState } from 'preact/hooks';
import { CheckRow, ScopeBar, TaskProgress } from '../design/task-components.jsx';
import { Notice } from '../design/components.jsx';

export function PreparationItems({ heading, items, checked, onCheck, description }) {
  const [remaining, setRemaining] = useState(false);
  const root = useRef(null);
  const all = useRef(null);
  const count = items.filter((item) => checked[item.id]).length;
  const visible = remaining ? items.filter((item) => !checked[item.id]) : items;
  function toggle(item, value) {
    const before = [...root.current.querySelectorAll('input[type="checkbox"]')];
    const index = before.indexOf(document.activeElement);
    onCheck(item.id, value);
    if (remaining && value && index >= 0)
      requestAnimationFrame(() => {
        if (
          !root.current ||
          before[index].isConnected ||
          (document.activeElement !== document.body && document.activeElement !== null)
        )
          return;
        const after = root.current.querySelectorAll('input[type="checkbox"]');
        (after[Math.min(index, after.length - 1)] || all.current)?.focus();
      });
  }
  return (
    <div ref={root} class="rg-prep-items">
      <div class="housing-preparation-heading">
        {heading}
        <TaskProgress label="준비 항목 확인 진행" count={count} total={items.length} />
      </div>
      {description && <p>{description}</p>}
      <ScopeBar
        label="준비 체크리스트 범위"
        value={remaining}
        onChange={setRemaining}
        options={[
          { value: false, label: '모두 보기', ref: all },
          { value: true, label: '남은 항목만' },
        ]}
      />
      {['공고 확인', '증빙 준비', '입주 준비'].map((group) => {
        const groupItems = visible.filter((item) => item.group === group);
        return (
          groupItems.length > 0 && (
            <fieldset key={group}>
              <legend>{group}</legend>
              {groupItems.map((item) => (
                <CheckRow
                  key={item.id}
                  title={item.title}
                  detail={item.detail}
                  checked={!!checked[item.id]}
                  onChange={(value) => toggle(item, value)}
                />
              ))}
            </fieldset>
          )
        );
      })}
      {remaining && !visible.length && (
        <Notice tone="success" role="status">
          남은 준비 항목이 없어요. 모두 보기에서 다시 고칠 수 있어요.
        </Notice>
      )}
    </div>
  );
}
