import { PageTitle } from "@/components/ui";

/** Vises inne på turen, så menyen (og «Avslutt» i deltakervisningen) fortsatt er der. */
export default function TripPageNotFound() {
  return <PageTitle title="Fant ikke siden" sub="Den finnes ikke, eller du har ikke tilgang til den." />;
}
