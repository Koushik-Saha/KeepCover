const PATHS: Record<string, string> = {
  work: "M4 8h16v11H4zM9 8V5.5h6V8M4 13h16",
  volunteering: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  education: "M2 9.5 12 4.5l10 5-10 5-10-5Zm4 2.3V16c0 1.4 2.7 3 6 3s6-1.6 6-3v-4.2M22 9.5V15",
  caregiving: "M8.5 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM17 12a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM3 21v-2.5A5.5 5.5 0 0 1 8.5 13a5.5 5.5 0 0 1 5 3.2M13.5 21v-1.5a3.5 3.5 0 0 1 7 0V21",
  other: "M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7L12 3.5Z",
};

export function CategoryIcon({ category, size = 28 }: { category: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[category] ?? PATHS.other} />
    </svg>
  );
}
