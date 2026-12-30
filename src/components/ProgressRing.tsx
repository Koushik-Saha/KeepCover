/** Large circular progress meter. Purely visual; the label carries the meaning. */
export function ProgressRing({
  value,
  max,
  label,
  center,
  sub,
  tone = "brand",
}: {
  value: number;
  max: number;
  label: string;
  center: string;
  sub: string;
  tone?: "brand" | "warn" | "ok";
}) {
  const size = 220;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const color = tone === "warn" ? "#8a4b00" : tone === "ok" ? "#146c2e" : "#0b5642";
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className="relative mx-auto h-[220px] w-[220px]"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#d5ebe3" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset .6s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
        <span className="text-6xl font-extrabold leading-none tracking-tight">{center}</span>
        <span className="mt-1 text-lg font-semibold text-ink-muted">{sub}</span>
      </div>
    </div>
  );
}
