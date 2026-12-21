import type { Metadata } from "next";
import Link from "next/link";
import { InstallGuide } from "@/components/install-guide";
import { Mountains } from "@/components/ui";

export const metadata: Metadata = { title: "Installer Blåtur" };

export default function InstallPage() {
  return (
    <div className="min-h-full pb-12">
      <header className="relative overflow-hidden bg-gradient-to-b from-fjord-950 to-fjord-800 pb-14 pt-[max(env(safe-area-inset-top),1.25rem)] text-white">
        <Mountains className="absolute inset-x-0 bottom-0 h-16 w-full text-fjord-950" />
        <div className="relative mx-auto max-w-xl px-4">
          <Link href="/" className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-fjord-200 hover:text-white"><span aria-hidden>‹</span> Forsiden</Link>
          <h1 className="mt-5 font-display text-3xl font-bold tracking-tight">Installer appen</h1>
          <p className="mt-1 text-fjord-200">Så får du varsel når det kommer hint, straffeshots og nytt i programmet.</p>
        </div>
      </header>
      <main className="relative mx-auto -mt-6 flex max-w-xl flex-col gap-4 px-4">
        <InstallGuide />
      </main>
    </div>
  );
}
