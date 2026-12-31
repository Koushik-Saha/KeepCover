/** Split a newline-separated locale string into list items. */
export const lines = (s: string) => s.split("\n").filter(Boolean);

export function BulletList({ text, className = "" }: { text: string; className?: string }) {
  return (
    <ul className={`list-disc space-y-1.5 pl-6 ${className}`}>
      {lines(text).map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

export function Section({ id, title, level = 3, children }: { id?: string; title: string; level?: 2 | 3; children: React.ReactNode }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <section id={id} className="space-y-2" aria-labelledby={id ? `${id}-h` : undefined}>
      <H id={id ? `${id}-h` : undefined} className="text-xl font-bold">
        {title}
      </H>
      {children}
    </section>
  );
}
