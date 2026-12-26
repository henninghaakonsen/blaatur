import Link from "next/link";
import { Avatar } from "@/components/ui";

export type HeaderProfile = { display_name: string; avatar_url: string | null };

/** Snarvei til Profil og varsler, øverst til høyre i toppen på alle hovedsidene. */
export function ProfileLink({ profile }: { profile: HeaderProfile | null }) {
  return (
    <Link href="/profil" aria-label="Profil og varsler"
      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/15 py-1 pl-1.5 pr-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/25">
      <Avatar name={profile?.display_name ?? ""} url={profile?.avatar_url} size={32} />
      Profil
    </Link>
  );
}
