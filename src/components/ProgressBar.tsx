export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className="h-6 w-full overflow-hidden rounded-full bg-brand-100 ring-1 ring-inset ring-brand-700/30"
    >
      <div className="h-full rounded-full bg-brand-700 transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}
