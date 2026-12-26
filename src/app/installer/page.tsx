import type { Metadata } from "next";
import Link from "next/link";
import { InstallGuide } from "@/components/install-guide";
import { BACK_LINK, Chevron, PageTitle, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "Installer Blåtur" };

export default function InstallPage() {
  return (
    <div className="min-h-full pb-12">
      <TopBar maxWidth="max-w-xl" back={<Link href="/" className={BACK_LINK}><Chevron direction="left" className="text-slate-600" /> Forsiden</Link>} />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-3">
        <PageTitle title="Installer appen" sub="Så får du varsel når det kommer hint, straffeshots og nytt i programmet." />
        <InstallGuide />
      </main>
    </div>
  );
}
