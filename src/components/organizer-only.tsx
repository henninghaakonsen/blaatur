export function OrganizerOnly() {
  return (
    <div className="card flex flex-col items-center gap-2 py-10 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-fjord-50 text-4xl">🤫</span>
      <h2 className="h2 mt-2">Dette er hemmelig</h2>
      <p className="muted">Bare arrangørene ser denne siden.</p>
    </div>
  );
}
