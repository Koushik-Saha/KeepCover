import type { DeadlineStatus } from "@prisma/client";

const styles: Record<DeadlineStatus, string> = {
  on_track: "bg-ok-50 text-ok-700 ring-ok-700/40",
  at_risk: "bg-warn-50 text-warn-800 ring-warn-700/40",
  submitted: "bg-brand-50 text-brand-800 ring-brand-700/40",
};

const icons: Record<DeadlineStatus, string> = { on_track: "✓", at_risk: "!", submitted: "✉" };

export function StatusBadge({ status, label }: { status: DeadlineStatus; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-bold ring-1 ring-inset ${styles[status]}`}
    >
      <span aria-hidden="true">{icons[status]}</span>
      {label}
    </span>
  );
}
