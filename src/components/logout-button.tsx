import { PostForm } from "@/components/pending";

/** Vanlig skjema til en API-rute, så utlogging virker også før siden er ferdig lastet. */
export function LogoutButton({ email }: { email?: string | null }) {
  return (
    <PostForm action="/auth/logout" className="flex flex-col gap-2" buttonClassName="btn-ghost w-full py-3" label="🚪 Logg ut" pendingLabel="Logger ut …"
      before={email && <p className="muted">Logget inn som <b className="font-semibold text-ink">{email}</b></p>} />
  );
}
