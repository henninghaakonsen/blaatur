import Link from "next/link";
import { Suspense } from "react";
import { getTripContext } from "@/lib/trip";
import { TripNav } from "./trip-nav";

export default function TripLayout(props: LayoutProps<"/tur/[id]">) {
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col px-4 pb-24 pt-6">
      <Suspense fallback={<div className="h-16" />}>
        <Header params={props.params} />
      </Suspense>
      <main className="flex flex-col gap-5">{props.children}</main>
    </div>
  );
}

async function Header({ params }: { params: LayoutProps<"/tur/[id]">["params"] }) {
  const { id } = await params;
  const { trip, isOrganizer } = await getTripContext(id);
  return (
    <header className="mb-5">
      <Link href="/" className="muted">← Alle turer</Link>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <h1 className="h1">{trip.name}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${isOrganizer ? "bg-amber-100 text-amber-800" : "bg-fjord-100 text-fjord-700"}`}>
          {isOrganizer ? "Arrangør" : "Deltaker"}
        </span>
      </div>
      <TripNav id={id} isOrganizer={isOrganizer} />
    </header>
  );
}
