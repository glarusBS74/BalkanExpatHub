// Мигновена обратна връзка при навигация, докато сървърът зарежда данните.
export default function Loading() {
  const block = 'rounded-soft bg-paper/80 border border-line/60';
  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-live="polite">
      <div className="h-9 w-72 rounded-2xl bg-sage-soft/70" />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className={`h-56 lg:col-span-3 ${block}`} />
        <div className={`h-56 lg:col-span-2 ${block}`} />
      </div>
      <div className={`h-72 ${block}`} />
    </div>
  );
}
