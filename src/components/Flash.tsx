export function Flash({ message, tone = "ok" }: { message?: string | null; tone?: "ok" | "error" }) {
  if (!message) return null;
  const cls =
    tone === "ok" ? "bg-ok-50 text-ok-700 ring-ok-700/30" : "bg-danger-50 text-danger-700 ring-danger-700/30";
  return (
    <p role="status" className={`mb-4 rounded-xl px-4 py-3 text-lg font-semibold ring-1 ring-inset ${cls}`}>
      {message}
    </p>
  );
}
