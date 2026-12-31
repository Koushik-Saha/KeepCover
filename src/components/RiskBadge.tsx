import type { Risk } from "@/lib/risk";

const styles: Record<Risk, string> = {
  red: "bg-danger-50 text-danger-700 ring-danger-700/50",
  yellow: "bg-warn-50 text-warn-800 ring-warn-700/50",
  green: "bg-ok-50 text-ok-700 ring-ok-700/50",
};
// Shape + text as well as color, so the status never depends on color alone.
const icons: Record<Risk, string> = { red: "‼", yellow: "!", green: "✓" };

export function RiskBadge({ risk, label }: { risk: Risk; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-bold ring-1 ring-inset ${styles[risk]}`}>
      <span aria-hidden="true">{icons[risk]}</span>
      {label}
    </span>
  );
}
