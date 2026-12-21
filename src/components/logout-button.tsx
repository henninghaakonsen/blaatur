/** Vanlig skjema (ikke klient-JS), så utlogging virker også før siden er ferdig lastet. */
export function LogoutButton({ email }: { email?: string | null }) {
  return (
    <form action="/auth/logout" method="post" className="flex flex-col gap-2">
      {email && <p className="muted">Logget inn som <b className="font-semibold text-ink">{email}</b></p>}
      <button className="btn-ghost w-full py-3">🚪 Logg ut</button>
    </form>
  );
}
