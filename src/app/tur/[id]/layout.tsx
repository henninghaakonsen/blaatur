import { Suspense } from "react";
import { getTripContext } from "@/lib/trip";
import { ProfileLink } from "@/components/profile-link";
import { BackLink } from "@/components/back-link";
import { TopBar } from "@/components/ui";
import { TripNav } from "./trip-nav";
import { InstallBanner } from "@/components/install-guide";

export default function TripLayout(props: LayoutProps<"/tur/[id]">) {
  return (
    <div className="min-h-full pb-28">
      <Suspense fallback={<div className="h-16" />}>
        <Header params={props.params} />
      </Suspense>
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 pt-3">{props.children}</main>
      <InstallBanner />
    </div>
  );
}

async function Header({ params }: { params: LayoutProps<"/tur/[id]">["params"] }) {
  const { id } = await params;
  const { profile, isOrganizer } = await getTripContext(id);
  return (
    <>
      <TopBar back={<BackLink />}>
        {isOrganizer && <span className="chip bg-sun-100 text-fjord-950">Arrangør</span>}
        <ProfileLink profile={profile} />
      </TopBar>
      <TripNav id={id} isOrganizer={isOrganizer} />
    </>
  );
}
