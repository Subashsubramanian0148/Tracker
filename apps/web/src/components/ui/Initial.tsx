/** One letter in a soft grey circle. `seed` is kept for callers; every person looks the same. */
export function Initial({ name }: { name: string; seed?: string | null }) {
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-ink-soft"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
