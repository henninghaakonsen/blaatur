import Link from "next/link";
import { Avatar } from "@/components/ui";

export type HeaderProfile = { display_name: string; avatar_url: string | null };

const TONES = { light: "bg-fjord-50 text-ink hover:bg-fjord-100", dark: "bg-white/15 text-white backdrop-blur hover:bg-white/25" };

/** Snarvei til Profil og varsler, øverst til høyre på alle hovedsidene. */
export function ProfileLink({ profile, tone = "light" }: { profile: HeaderProfile | null; tone?: keyof typeof TONES }) {
  return (
    <Link href="/profil" aria-label="Profil og varsler"
      className={`inline-flex min-h-11 items-center gap-2 rounded-full py-1 pl-1.5 pr-3.5 text-sm font-semibold transition ${TONES[tone]}`}>
      <Avatar name={profile?.display_name ?? ""} url={profile?.avatar_url} size={32} />
      Profil
    </Link>
  );
}
