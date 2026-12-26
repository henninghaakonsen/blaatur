import { describe, expect, it } from "vitest";
import { parseCriteria, parsePoints } from "./task-form";

const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [key, value] of Object.entries(values)) f.set(key, value);
  return f;
};

describe("parsePoints", () => {
  it("godtar hele tall fra 0", () => {
    expect(["0", "3", " 12 "].map((points) => parsePoints(form({ points })))).toEqual([0, 3, 12]);
  });
  it("avviser tomt, negativt, desimaler, tekst og urimelig mange", () => {
    expect(["", "-1", "1.5", "mange", "100000"].map((points) => parsePoints(form({ points })))).toEqual([null, null, null, null, null]);
  });
});

describe("parseCriteria", () => {
  it("leser norske desimaler og hopper over tomme felt", () => {
    expect(parseCriteria(form({ sport: "Run", min_km: "7,5", sum_km: "", window: "total" })))
      .toEqual({ sports: ["Run"], min_km: 7.5, window: "total", repeat: false });
  });
  it("gjentar bare når perioden er én uke", () => {
    expect(parseCriteria(form({ sum_minutes: "150", window: "week", repeat: "on" }))).toMatchObject({ window: "week", repeat: true });
    expect(parseCriteria(form({ sum_minutes: "150", window: "total", repeat: "on" }))).toMatchObject({ window: "total", repeat: false });
  });
  it("runder antall økter opp til et helt tall, og ser bort fra ukjente aktiviteter", () => {
    expect(parseCriteria(form({ count: "2,5", sport: "Tull" }))).toMatchObject({ count: 3, sports: [] });
  });
});
