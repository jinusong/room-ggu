import { forwardRef } from 'preact/compat';
import { useId } from 'preact/hooks';
import { Icon } from '../ui/icons.js';
import './components.css';

const classes = (...names) => names.filter(Boolean).join(' ');

export const Action = forwardRef(function Action(
  { variant = 'primary', href, disabled, class: extra, className, children, ...props },
  ref,
) {
  const common = {
    ...props,
    ref,
    class: classes('rg-action', extra, className),
    'data-variant': variant,
  };
  if (href != null) {
    return disabled ? (
      <a
        {...common}
        role="link"
        aria-disabled="true"
        tabIndex={-1}
        onClick={(e) => e.preventDefault()}
      >
        {children}
      </a>
    ) : (
      <a {...common} href={href}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" {...common} disabled={disabled}>
      {children}
    </button>
  );
});

export const FilterButton = forwardRef(function FilterButton(
  { selected, class: extra, className, children, ...props },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      class={classes('rg-filter', extra, className)}
      aria-pressed={selected}
    >
      {children}
    </button>
  );
});

export function Field({ label, id, help, error, class: extra, className, children, ...props }) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const describedBy = error || help ? controlId + '-hint' : undefined;
  return (
    <div {...props} class={classes('rg-field', extra, className)}>
      <label for={controlId} class="rg-field-label">
        {label}
      </label>
      {children({ id: controlId, describedBy, invalid: error ? true : undefined })}
      {describedBy && (
        <small id={describedBy} class="rg-field-hint" data-invalid={error ? 'true' : undefined}>
          {error || help}
        </small>
      )}
    </div>
  );
}

export const Choice = forwardRef(function Choice(
  { label, description, checked, disabled, class: extra, className, ...props },
  ref,
) {
  const id = useId();
  return (
    <label class={classes('rg-choice', extra, className)}>
      <input
        aria-labelledby={id + '-label'}
        aria-describedby={description ? id + '-help' : undefined}
        {...props}
        ref={ref}
        type="radio"
        checked={checked}
        disabled={disabled}
      />
      <span>
        <strong id={id + '-label'}>{label}</strong>
        {description && <small id={id + '-help'}>{description}</small>}
      </span>
    </label>
  );
});

const marks = {
  neutral: 'list',
  info: 'circle-help',
  success: 'check',
  warning: 'triangle-alert',
  danger: 'circle-alert',
};

export function StatusTag({ tone = 'neutral', class: extra, className, children, ...props }) {
  return (
    <span {...props} class={classes('rg-status-tag', extra, className)} data-tone={tone}>
      {children}
    </span>
  );
}

export function Measure({ kind = 'draft', class: extra, className, children, ...props }) {
  return (
    <span {...props} class={classes('rg-measure', extra, className)} data-kind={kind}>
      {children}
    </span>
  );
}

export function Notice({
  tone = 'info',
  title,
  children,
  action,
  class: extra,
  className,
  ...props
}) {
  return (
    <div {...props} class={classes('rg-notice', extra, className)} data-tone={tone}>
      <Icon name={marks[tone]} size={20} />
      <div class="rg-notice-body">
        {title && <strong>{title}</strong>}
        {children}
        {action}
      </div>
    </div>
  );
}
