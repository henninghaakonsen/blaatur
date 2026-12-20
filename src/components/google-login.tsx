"use client";
import { createClient } from "@/lib/supabase/client";

export function GoogleLogin({ next = "/" }: { next?: string }) {
  async function login() {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
  }
  return (
    <button onClick={login} className="btn w-full">
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <path fill="#fff" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a5.98 5.98 0 0 1 0-11.96c1.84 0 3.07.78 3.78 1.46l2.57-2.48C16.7 3.67 14.56 2.7 12 2.7a9.3 9.3 0 1 0 0 18.6c5.37 0 8.93-3.77 8.93-9.09 0-.61-.07-1.08-.16-1.55z" />
      </svg>
      Logg inn med Google
    </button>
  );
}
