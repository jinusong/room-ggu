import { useId, useRef, useLayoutEffect } from 'preact/hooks';
import { Icon } from '../ui/icons.js';
import { Action, FilterButton, StatusTag } from './components.jsx';
import './task-components.css';

export function SearchField({ label, id, value, onChange, inputRef }) {
  return (
    <label class="rg-search">
      <Icon name="search" size={19} />
      <input
        id={id}
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onInput={(e) => onChange(e.currentTarget.value)}
      />
    </label>
  );
}

export function ScopeBar({ label, options, value, onChange }) {
  return (
    <div class="rg-scopes" role="group" aria-label={label}>
      {options.map((option) => (
        <FilterButton
          key={option.value}
          ref={option.ref}
          selected={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} size={15} />}
          {option.label}
        </FilterButton>
      ))}
    </div>
  );
}

export function StepNav({ label, steps, current, onSelect }) {
  const position = steps.findIndex((step) => step.id === current);
  return (
    <nav class="housing-steps rg-steps" aria-label={label}>
      {steps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          aria-current={current === step.id ? 'step' : undefined}
          disabled={index > position}
          onClick={() => onSelect(step.id)}
        >
          <span>{index + 1}</span>
          {step.title}
          {step.optional && <small>선택</small>}
        </button>
      ))}
    </nav>
  );
}

export function ReviewRow({ title, tone, status, detail, actionLabel, onEdit }) {
  return (
    <li class="rg-review-row">
      <div>
        <strong>{title}</strong>
        <StatusTag tone={tone}>{status}</StatusTag>
      </div>
      <p>{detail}</p>
      {onEdit && (
        <Action
          variant="quiet"
          class="housing-edit-answer"
          aria-label={actionLabel}
          onClick={onEdit}
        >
          이 항목 확인하기 <Icon name="arrow-right" size={14} />
        </Action>
      )}
    </li>
  );
}

export function TaskProgress({ label, count, total }) {
  return (
    <div class="rg-task-progress">
      <span role="status">
        {count} / {total} 확인
      </span>
      {total > 0 && <progress aria-label={label} value={count} max={total} />}
    </div>
  );
}

export function CheckRow({ title, detail, checked, onChange }) {
  const id = useId();
  return (
    <label class={'rg-check-row' + (checked ? ' is-checked' : '')}>
      <input
        type="checkbox"
        checked={checked}
        aria-describedby={detail ? id : undefined}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span>
        <strong>{title}</strong>
        {detail && <small id={id}>{detail}</small>}
      </span>
    </label>
  );
}

export function Disclosure({ title, children }) {
  return (
    <details class="rg-disclosure">
      <summary>
        {title}
        <Icon name="chevron-down" size={16} />
      </summary>
      {children}
    </details>
  );
}

export function ComparisonTable({ label, columns, rows }) {
  return (
    <div class="rg-table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table class="rg-comparison" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">항목</th>
            {columns.map((c) => (
              <th scope="col" key={c.key}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {columns.map((c) => (
                <td key={c.key}>{row.cell(c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DialogPanel({ title, describedBy, sheet, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      class={'rg-dialog hp-dialog' + (sheet ? ' rg-sheet hp-sheet' : '')}
      ref={ref}
      aria-label={title}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          onClose();
      }}
    >
      <div class="rg-dialog-head hp-dialog-head">
        <h2>{title}</h2>
        <button type="button" aria-label="닫기" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function FactList({ facts }) {
  return (
    <dl class="rg-facts">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
