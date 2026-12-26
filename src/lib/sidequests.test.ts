import { describe, expect, it } from "vitest";
import { boardTotal, checkSidequestDates, dateNote, sidequestEnd, sortBoard, standing, taskWindow, trainingActive, trainingPeriod, usesWorkouts } from "./sidequests";

describe("sidequestEnd", () => {
  it("bruker egen sluttdato når den finnes", () => {
    expect(sidequestEnd({ ends_on: "2027-06-01" }, "2027-09-16")).toBe("2027-06-01");
  });
  it("varer ellers til dagen før turen", () => {
    expect(sidequestEnd({ ends_on: null }, "2027-09-16")).toBe("2027-09-15");
  });
});

describe("checkSidequestDates (endre start og slutt)", () => {
  const trip = "2027-09-16";
  it("godtar en periode, også på én dag", () => {
    expect(checkSidequestDates("2026-12-25", "2027-06-01", trip)).toBeNull();
    expect(checkSidequestDates("2026-12-25", "2026-12-25", trip)).toBeNull();
  });
  it("godtar tom sluttdato når den starter før turen", () => {
    expect(checkSidequestDates("2027-09-15", null, trip)).toBeNull();
    expect(checkSidequestDates("2027-09-16", null, trip)).toMatch(/før turen/);
  });
  it("avviser slutt før start", () => {
    expect(checkSidequestDates("2027-02-01", "2027-01-31", trip)).toMatch(/Sluttdatoen/);
  });
  it("avviser manglende og ugyldige datoer", () => {
    expect(checkSidequestDates(null, null, trip)).toMatch(/startdato/);
    expect(checkSidequestDates("2027-02-31", null, trip)).toMatch(/startdato/);
    expect(checkSidequestDates("2027-02-01", "tull", trip)).toMatch(/sluttdato/);
  });
});

describe("taskWindow", () => {
  const own = { starts_on: "2027-01-01", ends_on: "2027-01-31", published: false };
  it("bruker oppgavens egne verdier når den står alene", () => {
    expect(taskWindow(own, null, "2027-09-16")).toEqual({ from: "2027-01-01", to: "2027-01-31", published: false });
  });
  it("bruker gruppens verdier når den hører til en gruppe", () => {
    expect(taskWindow(own, { starts_on: "2027-03-01", ends_on: null, published: true }, "2027-09-16")).toEqual({ from: "2027-03-01", to: "2027-09-15", published: true });
  });
});

describe("trening på tvers av oppgavene", () => {
  const t = (rule: "manual" | "workout", from: string, to: string, published = true) => ({ rule, window: { from, to, published } });
  const tasks = [t("workout", "2027-02-01", "2027-03-01"), t("workout", "2027-01-10", "2027-01-20"), t("manual", "2026-01-01", "2028-01-01"), t("workout", "2026-06-01", "2028-01-01", false)];
  it("perioden går fra første start til siste slutt, uten skjulte og manuelle oppgaver", () => {
    expect(trainingPeriod(tasks)).toEqual({ from: "2027-01-10", to: "2027-03-01" });
    expect(trainingPeriod([tasks[2]])).toBeNull();
  });
  it("er aktiv bare når en synlig treningsoppgave pågår", () => {
    expect(trainingActive(tasks, "2027-01-20")).toBe(true);
    expect(trainingActive(tasks, "2027-01-25")).toBe(false);
  });
});

describe("usesWorkouts (trening er en oppgavetype)", () => {
  it("er sann når minst én oppgave løses av økter", () => {
    expect(usesWorkouts([{ rule: "manual" }, { rule: "workout" }])).toBe(true);
  });
  it("er usann for en sidequest med bare avkrysningsoppgaver", () => {
    expect(usesWorkouts([{ rule: "manual" }])).toBe(false);
  });
  it("er usann for en sidequest uten oppgaver", () => {
    expect(usesWorkouts([])).toBe(false);
  });
});

describe("topplista i km eller minutter", () => {
  const rows = [
    { name: "Kari", distance_m: 30000, moving_time_s: 7200 },
    { name: "Ola", distance_m: "5000", moving_time_s: "14400" },
  ];

  it("rangerer på aktive minutter uavhengig av distanse", () => {
    expect(sortBoard(rows, "minutter").map((r) => r.name)).toEqual(["Ola", "Kari"]);
    expect(sortBoard(rows, "km").map((r) => r.name)).toEqual(["Kari", "Ola"]);
  });

  it("summerer for hele gjengen uten å endre lista", () => {
    expect(boardTotal(rows, "minutter")).toBe(21600);
    expect(boardTotal(rows, "km")).toBe(35000);
    expect(rows[0].name).toBe("Kari");
  });
});

describe("dateNote", () => {
  const w = { from: "2027-01-01", to: "2027-01-31" };
  it("sier når oppgaven starter, slutter og er over", () => {
    expect(dateNote(w, w.to, "2026-12-26")).toBe("Starter 1. januar, varer til 31. januar");
    expect(dateNote(w, w.to, "2027-01-31")).toBe("Til 31. januar");
    expect(dateNote(w, w.to, "2027-02-01")).toBe("Varte til 31. januar");
  });
  it("sier ingenting om en oppgave som varer til turen", () => {
    expect(dateNote(w, null, "2027-01-10")).toBeNull();
    expect(dateNote(w, null, "2026-12-26")).toBe("Starter 1. januar");
  });
});

describe("standing", () => {
  const tasks = [{ id: "a", points: 3 }, { id: "uke", points: 2 }];
  const c = (task_id: string, user_id: string, periods = 1) => ({ task_id, user_id, periods });
  it("ganger ukesmål med uker, og teller bare gruppens oppgaver", () => {
    const all = [c("a", "ola"), c("uke", "ola", 4), c("a", "kari"), c("uke", "kari", 5), c("annen", "ola", 9)];
    expect(standing(tasks, all, "ola")).toEqual({ points: 11, rank: 2 });
    expect(standing(tasks, all, "kari")).toEqual({ points: 13, rank: 1 });
  });
  it("gir ingen plassering uten poeng, og samme plassering ved likt", () => {
    expect(standing(tasks, [c("a", "ola"), c("a", "kari")], "per")).toEqual({ points: 0, rank: null });
    expect(standing(tasks, [c("a", "ola"), c("a", "kari")], "kari").rank).toBe(1);
  });
});
