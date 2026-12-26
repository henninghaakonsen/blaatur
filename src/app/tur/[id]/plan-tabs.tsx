import Link from "next/link";
import { PageTitle, SEGMENTS, segment } from "@/components/ui";

/** Plan og hint deler én fane i menyen. Begge er bare for arrangører. */
export function PlanTabs({ tripId, active }: { tripId: string; active: "plan" | "hint" }) {
  const tab = (key: "plan" | "hint", label: string) => (
    <Link href={`/tur/${tripId}/${key}`} aria-current={active === key ? "page" : undefined} className={segment(active === key)}>{label}</Link>
  );
  return (
    <>
      <PageTitle title="Plan" sub="Bare arrangørene ser hele planen. Deltakerne får det dere slipper som hint eller viser i pakkelisten." />
      <nav aria-label="Plan eller hint" className={SEGMENTS}>{tab("plan", "Program")}{tab("hint", "Hint")}</nav>
    </>
  );
}
