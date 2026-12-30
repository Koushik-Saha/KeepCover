"use client";

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn-primary w-full print:hidden">
      <span aria-hidden="true">🖨</span> {label}
    </button>
  );
}
