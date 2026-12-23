import { describe, expect, it } from "vitest";
import { budgetSummary, installmentStatus, osloToday, parseKr, parseVippsNumber, parseVippsUrl, type BudgetItem } from "./payments";

const item = (amount_kr: number, per_person = false): BudgetItem => ({ id: "x", title: "x", amount_kr, per_person });

describe("budgetSummary", () => {
  it("ganger poster per person med antall personer og deler resten likt", () => {
    expect(budgetSummary([item(12_000), item(1_500, true)], 6)).toEqual({ total: 21_000, perPerson: 3_500 });
  });
  it("runder opp per person, så budsjettet alltid dekkes", () => {
    expect(budgetSummary([item(1_000)], 3).perPerson).toBe(334);
  });
  it("tåler tomt budsjett og ingen personer", () => {
    expect(budgetSummary([], 0)).toEqual({ total: 0, perPerson: 0 });
  });
});

describe("installmentStatus", () => {
  it.each([
    ["betalt, selv etter fristen", "2027-01-01", true, "paid"],
    ["fristen var i går", "2027-02-28", false, "overdue"],
    ["fristen er i dag", "2027-03-01", false, "soon"],
    ["en uke igjen", "2027-03-08", false, "soon"],
    ["mer enn en uke igjen", "2027-03-09", false, "upcoming"],
  ] as const)("%s", (_navn, due, paid, expected) => {
    expect(installmentStatus(due, paid, "2027-03-01")).toBe(expected);
  });
});

describe("osloToday", () => {
  it("er neste dag i Norge når det er sent på kvelden i UTC", () => {
    expect(osloToday(new Date("2027-06-30T22:30:00Z"))).toBe("2027-07-01");
  });
});

describe("parseKr", () => {
  it.each([["1500", 1500], ["1 500 kr", 1500], ["1\u00a0500", 1500], ["1.500,-", 1500], ["1500,00", 1500], ["12.000", 12000]])("tolker %s", (s, n) => {
    expect(parseKr(s)).toBe(n);
  });
  it.each(["", "0", "-5", "1500,50", "1.5", "abc", "99999999999", null])("avviser %s", (s) => {
    expect(parseKr(s)).toBeNull();
  });
});

describe("parseVippsUrl", () => {
  it.each(["https://qr.vipps.no/box/81f76bde/pay-in", "https://vipps.no/x", "https://pay.vippsmobilepay.com/a?b=1"])("godtar %s", (u) => {
    expect(parseVippsUrl(u)).toBe(u);
  });
  it("finner lenken i tekst som er delt fra Vipps", () => {
    expect(parseVippsUrl("Bli med i boksen: https://qr.vipps.no/box/1 Hilsen Kari")).toBe("https://qr.vipps.no/box/1");
  });
  it.each([
    "javascript:alert(1)", "http://vipps.no/x", "https://evil.com/vipps.no", "https://vipps.no.evil.com/x", "https://evilvipps.no/x",
    "https://vipps.no@evil.com/x", "https://a:b@vipps.no/x", "https://vipps.no:8443/x", "", null,
  ])("avviser %s", (u) => {
    expect(parseVippsUrl(u)).toBeNull();
  });
});

describe("parseVippsNumber", () => {
  it.each([["900 00 000", "90000000"], ["+47 90000000", "90000000"], ["004790000000", "90000000"], ["12345", "12345"]])("rydder %s", (s, n) => {
    expect(parseVippsNumber(s)).toBe(n);
  });
  it.each(["", "123", "ring meg", null])("avviser %s", (s) => {
    expect(parseVippsNumber(s)).toBeNull();
  });
});
