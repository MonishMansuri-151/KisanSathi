import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, error, id, className = '', ...props },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = helperText ? `${inputId}-helper` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, helperId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="w-full space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-ink-primary"
      >
        {label}
      </label>

      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={[
          'block min-h-[44px] w-full rounded-md border bg-surface-card px-3 py-2 text-base text-ink-primary sm:text-sm',
          'placeholder:text-ink-muted',
          'focus:outline-none focus:ring-2 focus:ring-offset-1',
          error
            ? 'border-red-600 focus:border-red-600 focus:ring-red-600/30'
            : 'border-border-strong focus:border-forest-700 focus:ring-forest-700/25',
          'disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
      {!error && helperText && (
        <p id={helperId} className="text-xs text-ink-muted">
          {helperText}
        </p>
      )}
    </div>
  );
});
