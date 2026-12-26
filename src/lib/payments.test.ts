import { describe, expect, it } from "vitest";
import { deadlineText, installmentStatus, monthlyDates, nextPartNumber, osloToday, parseKr, parseVippsNumber, parseVippsUrl, splitAmount } from "./payments";

describe("splitAmount", () => {
  it.each([[7000, 2, [3500, 3500]], [7000, 3, [2334, 2333, 2333]], [100, 1, [100]]])("deler %i i %i", (total, n, expected) => {
    expect(splitAmount(total, n)).toEqual(expected);
  });
  it("summen er alltid lik totalen", () => {
    for (let n = 1; n <= 12; n++) expect(splitAmount(6999, n).reduce((a, b) => a + b, 0)).toBe(6999);
  });
});

describe("nextPartNumber", () => {
  it.each([[[], 1], [["Første betaling"], 2], [["Betaling 1", "Betaling 3"], 4]] as [string[], number][])("%j → %i", (titles, n) => {
    expect(nextPartNumber(titles.map((title) => ({ title })))).toBe(n);
  });
});

describe("monthlyDates", () => {
  it("gir samme dag hver måned, også over nyttår", () => {
    expect(monthlyDates("2026-12-15", 3, "2027-09-15")).toEqual(["2026-12-15", "2027-01-15", "2027-02-15"]);
  });
  it("bruker siste dag i korte måneder", () => {
    expect(monthlyDates("2027-01-31", 3, "2027-09-15")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("går ikke forbi siste mulige frist", () => {
    expect(monthlyDates("2027-08-01", 3, "2027-09-15")).toEqual(["2027-08-01", "2027-09-01", "2027-09-15"]);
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

describe("deadlineText", () => {
  it.each([
    ["paid", "Frist 1. mars"], ["upcoming", "Frist 1. mars"], ["soon", "Snart frist: 1. mars"], ["overdue", "Fristen var 1. mars"],
  ] as const)("%s → %s", (status, expected) => {
    expect(deadlineText("2027-03-01", status)).toBe(expected);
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
