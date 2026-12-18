export interface SpinnerProps {
  label?: string;
  size?: 'sm' | 'md';
}

const sizeClasses = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
};

export function Spinner({ label = 'Loading...', size = 'md' }: SpinnerProps) {
  return (
    <div role="status" className="inline-flex items-center gap-2.5 text-sm text-ink-secondary">
      <span
        aria-hidden="true"
        className={[
          'inline-block shrink-0 rounded-full border-forest-700 border-t-transparent animate-spin',
          sizeClasses[size],
        ].join(' ')}
      />
      <span>{label}</span>
    </div>
  );
}
