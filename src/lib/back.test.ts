import { describe, expect, it } from "vitest";
import { backTarget, EMPTY_TRAIL, pushed, restored, returned, stepsBack, traversed, wentBack } from "./back";

const T = "/tur/1";
const walk = (...paths: string[]) => paths.reduce(pushed, EMPTY_TRAIL);
const back = (...paths: string[]) => backTarget(paths.at(-1)!, walk(...paths));

describe("backTarget", () => {
  it.each(["betaling", "pakkeliste", "plan", "hint", "gjengen", "sidequests"])("%s går til Reisen", (section) => {
    expect(back("/", T, `${T}/${section}`)).toEqual({ href: T, label: "Reisen" });
    expect(back(`${T}/${section}`)).toEqual({ href: T, label: "Reisen" }); // åpnet direkte, f.eks. fra et varsel
  });

  it("Reisen går til turlisten, også når man kom fra en annen side på turen", () => {
    expect(back("/", T, `${T}/betaling`, T)).toEqual({ href: "/", label: "Alle turer" });
  });

  it("en gruppe går dit den ble åpnet fra", () => {
    expect(back(T, `${T}/sidequests/a`)).toEqual({ href: T, label: "Reisen" });
    expect(back(T, `${T}/sidequests`, `${T}/sidequests/a`)).toEqual({ href: `${T}/sidequests`, label: "Oppgaver" });
    expect(back(`${T}/sidequests/a`)).toEqual({ href: `${T}/sidequests`, label: "Oppgaver" });
    expect(back("/tur/2", `${T}/sidequests/a`).href).toBe(`${T}/sidequests`);
  });

  it("skjemaene for oppgaver og grupper går til gruppen de ble åpnet fra, ellers til lista", () => {
    const list = { href: `${T}/sidequests`, label: "Oppgaver" };
    expect(back(`${T}/sidequests`, `${T}/sidequests/oppgave/ny`)).toEqual(list);
    expect(back(`${T}/sidequests/a`, `${T}/sidequests/oppgave/b`)).toEqual({ href: `${T}/sidequests/a`, label: "Gruppen" });
    expect(back(`${T}/sidequests/oppgave/b`, `${T}/sidequests/gruppe/a`)).toEqual(list);
    expect(back("/tur/2/sidequests/a", `${T}/sidequests/oppgave/b`)).toEqual(list);
  });

  it("profilen går dit den ble åpnet fra", () => {
    expect(back("/", "/profil")).toEqual({ href: "/", label: "Alle turer" });
    expect(back("/", T, "/profil")).toEqual({ href: T, label: "Reisen" });
    expect(back(T, `${T}/pakkeliste`, "/profil")).toEqual({ href: `${T}/pakkeliste`, label: "Pakking" });
    expect(back(`${T}/sidequests/a`, "/profil")).toEqual({ href: `${T}/sidequests/a`, label: "Gruppen" });
  });

  it("profilen og installeringen peker aldri på hverandre", () => {
    expect(back("/profil", "/installer")).toEqual({ href: "/profil", label: "Profil" });
    expect(back("/installer", "/profil")).toEqual({ href: "/", label: "Alle turer" });
  });

  it("er riktig allerede før den nye siden er lagt til i sporet", () => {
    expect(backTarget("/profil", walk("/", T)).href).toBe(T);
  });

  it("personvern går til forsiden", () => expect(back("/", "/personvern")).toEqual({ href: "/", label: "Forsiden" }));
});

describe("sporet", () => {
  it("teller steg til siden i nettleserens historikk", () => {
    expect(stepsBack(walk("/", T, `${T}/betaling`), T)).toBe(1);
    expect(stepsBack(walk("/", T, `${T}/sidequests`, `${T}/pakkeliste`), T)).toBe(2);
    expect(stepsBack(walk(`${T}/betaling`), T)).toBe(0);
  });

  it("tilbake fjerner siden man forlot, så neste tilbake går videre bakover", () => {
    const trail = wentBack(walk("/", T, "/profil", "/installer"), "/profil");
    expect(backTarget("/profil", trail).href).toBe(T);
    expect(stepsBack(trail, T)).toBe(1);
  });

  it("bruker lenke når nettleserens fram-knapp har gjort historikken usikker", () => {
    const forward = traversed(traversed(walk("/", T), "/"), T);
    expect(forward.paths).toEqual(["/", T]);
    expect(stepsBack(forward, "/")).toBe(0);
  });

  it("stoler ikke på historikken etter fram til en side som ligger der flere ganger", () => {
    const trail = [`${T}/betaling`, T].reduce(traversed, walk("/", T, `${T}/betaling`, T));
    expect(backTarget(T, trail).href).toBe("/");
    expect(stepsBack(trail, "/")).toBe(0);
  });

  it("stoler ikke på historikken etter flere steg tilbake på en gang", () => {
    expect(stepsBack(traversed(walk("/", T, `${T}/betaling`, T, `${T}/plan`), T), "/")).toBe(0);
  });

  it("teller riktig igjen for sider som åpnes etter nettleserens tilbake", () => {
    const trail = pushed(traversed(walk("/", T, `${T}/betaling`), T), `${T}/plan`);
    expect(stepsBack(trail, T)).toBe(1);
  });

  it("bruker aldri nettleserens tilbake forbi en side som ble åpnet på nytt med lenke", () => {
    const trail = returned(walk("/", T, "/profil", "/installer"), "/profil");
    expect(trail.paths).toEqual(["/", T, "/profil"]);
    expect(stepsBack(trail, T)).toBe(0);
    expect(stepsBack(pushed(trail, "/installer"), "/profil")).toBe(1);
  });

  it("husker hvor man kom fra etter ny lasting, men går dit med lenke", () => {
    const trail = pushed(restored(JSON.stringify(["/", T, "/profil"])), "/profil");
    expect(backTarget("/profil", trail).href).toBe(T);
    expect(stepsBack(trail, T)).toBe(0);
  });

  it("hopper over invitasjonslenken, som bare sender videre", () => {
    const trail = walk("/", "/bli-med/abc", T);
    expect(trail.paths).toEqual(["/", T]);
    expect(stepsBack(trail, "/")).toBe(0);
  });

  it("holder seg til en fast lengde uten å miste tellingen", () => {
    const trail = walk(...Array.from({ length: 80 }, (_, i) => `/tur/${i}`));
    expect(trail.paths).toHaveLength(50);
    expect(stepsBack(trail, "/tur/78")).toBe(1);
  });

  it.each([null, "ikke json", "{}", "[1]", '["//evil.no"]', '["https://evil.no"]'])("forkaster ugyldig lagret spor: %s", (stored) =>
    expect(restored(stored)).toEqual(EMPTY_TRAIL));
});
