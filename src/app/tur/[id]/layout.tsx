import Link from "next/link";
import { Suspense } from "react";
import { getTripContext } from "@/lib/trip";
import { fmtDate } from "@/lib/util";
import { Mountains } from "@/components/ui";
import { TripNav } from "./trip-nav";
import { InstallBanner } from "@/components/install-guide";

export default function TripLayout(props: LayoutProps<"/tur/[id]">) {
  return (
    <div className="min-h-full pb-28">
      <Suspense fallback={<div className="h-44 bg-fjord-900" />}>
        <Header params={props.params} />
      </Suspense>
      <main className="relative mx-auto -mt-6 flex max-w-2xl flex-col gap-4 px-4">{props.children}</main>
      <InstallBanner />
    </div>
  );
}

async function Header({ params }: { params: LayoutProps<"/tur/[id]">["params"] }) {
  const { id } = await params;
  const { trip, isOrganizer } = await getTripContext(id);
  return (
    <>
      <header className="relative overflow-hidden bg-gradient-to-b from-fjord-950 via-fjord-900 to-fjord-700 pb-12 pt-[max(env(safe-area-inset-top),1.25rem)] text-white">
        <Mountains className="absolute inset-x-0 bottom-0 h-20 w-full text-fjord-950" />
        <div className="absolute right-6 top-24 h-12 w-12 rounded-full bg-sun-400 opacity-90" aria-hidden />
        <div className="relative mx-auto max-w-2xl px-4">
          <div className="flex items-center justify-between">
            <Link href="/" className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-fjord-200 hover:text-white">
              <span aria-hidden>‹</span> Alle turer
            </Link>
            <span className={`chip ${isOrganizer ? "bg-sun-400 text-fjord-950" : "bg-white/15 text-white backdrop-blur"}`}>
              {isOrganizer ? "🔑 Arrangør" : "Deltaker"}
            </span>
          </div>
          <h1 className="mt-5 font-display text-4xl font-bold tracking-tight">{trip.name}</h1>
          <p className="mt-1 text-fjord-200">{fmtDate(trip.starts_on, { day: "numeric", month: "long" })} – {fmtDate(trip.ends_on)}</p>
        </div>
      </header>
      <TripNav id={id} isOrganizer={isOrganizer} />
    </>
  );
}
