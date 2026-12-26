import type { Metadata } from "next";
import { InstallGuide } from "@/components/install-guide";
import { BackLink } from "@/components/back-link";
import { PageTitle, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "Installer Blåtur" };

export default function InstallPage() {
  return (
    <div className="min-h-full pb-12">
      <TopBar maxWidth="max-w-xl" back={<BackLink />} />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-3">
        <PageTitle title="Installer appen" sub="Så får du varsel når det kommer hint, straffeshots og nytt i programmet." />
        <InstallGuide />
      </main>
    </div>
  );
}
