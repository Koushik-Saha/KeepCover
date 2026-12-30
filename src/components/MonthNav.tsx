import Link from "next/link";
import { addMonths, formatMonth, type MonthKey } from "@/lib/dates";

export function MonthNav({
  month,
  basePath,
  intl,
  prevLabel,
  nextLabel,
  maxMonth,
}: {
  month: MonthKey;
  basePath: string;
  intl: string;
  prevLabel: string;
  nextLabel: string;
  maxMonth: MonthKey;
}) {
  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);
  const sep = basePath.includes("?") ? "&" : "?";
  return (
    <nav aria-label={formatMonth(month, intl)} className="mb-4 flex items-center justify-between gap-2 print:hidden">
      <Link href={`${basePath}${sep}month=${prev}`} className="btn-secondary px-3" aria-label={prevLabel}>
        <span aria-hidden="true">←</span>
      </Link>
      <p className="text-xl font-bold" aria-live="polite">
        {formatMonth(month, intl)}
      </p>
      {next <= maxMonth ? (
        <Link href={`${basePath}${sep}month=${next}`} className="btn-secondary px-3" aria-label={nextLabel}>
          <span aria-hidden="true">→</span>
        </Link>
      ) : (
        <span className="min-w-tap" />
      )}
    </nav>
  );
}
