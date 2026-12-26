import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { buildJourney } from "@/lib/journey";
import { JourneyTimeline } from "./journey";

const render = (due_on: string, paid: boolean) => {
  const journey = buildJourney({
    now: new Date("2026-12-26T11:00:00Z"), trip: { starts_on: "2027-09-16", ends_on: "2027-09-19" }, hints: [],
    installments: [{ id: "x", title: "Depositum", amount_kr: 500, due_on }], paid: new Set(paid ? ["x"] : []),
  });
  return renderToStaticMarkup(createElement(JourneyTimeline, { journey, today: "2026-12-26", now: null, packCount: 0 })).replace(/<[^>]+>/g, "");
};

describe("betalinger på tidslinjen viser status med ord", () => {
  test.each([
    ["betalt etter fristen", "2026-12-10", true, "500 krBetalt"],
    ["betalt før fristen", "2027-02-15", true, "500 krBetalt"],
    ["ikke betalt", "2027-02-15", false, "500 kr · Frist 15. februarIkke betalt"],
    ["fristen er ute", "2026-12-10", false, "500 kr · Fristen var 10. desemberIkke betalt"],
  ])("%s", (_navn, due, paid, expected) => {
    expect(render(due, paid)).toContain(expected);
  });
});

test("«I dag» viser neste punkt når det ikke er noe annet å vise", () => {
  expect(render("2027-02-15", false)).toContain("Neste: Depositum om 51 dager");
  expect(render("2027-02-15", true)).toContain("Neste: Pakk sekken om 263 dager");
});
