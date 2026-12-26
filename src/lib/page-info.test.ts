import { describe, expect, it } from "vitest";
import { pageInfo } from "./page-info";

const TRIP = "0b0f7a52-3a54-4a27-9c39-1f3f0f6f2a11", QUEST = "9d3c1c1e-6f0e-4a51-8d9b-7b1f3e0c4d22";

describe("pageInfo", () => {
  it("gir mønster og interne id-er", () => {
    expect(pageInfo("/")).toEqual({ page: "/" });
    expect(pageInfo(`/tur/${TRIP}/plan`)).toEqual({ page: "/tur/:tripId/plan", tripId: TRIP });
    expect(pageInfo(`/tur/${TRIP}/sidequests/${QUEST}`)).toEqual({ page: "/tur/:tripId/sidequests/:sidequestId", tripId: TRIP, sidequestId: QUEST });
    expect(pageInfo(`/tur/${TRIP}/sidequests/oppgave/${QUEST}`)).toEqual({ page: "/tur/:tripId/sidequests/oppgave/:taskId", tripId: TRIP, taskId: QUEST });
    expect(pageInfo(`/tur/${TRIP}/sidequests/gruppe/ny`)).toEqual({ page: "/tur/:tripId/sidequests/gruppe/ny", tripId: TRIP });
  });

  it("utelater invitasjonskoder, demo-nøkkelen og annet ukjent", () => {
    expect(pageInfo("/bli-med/hemmelig-kode")).toEqual({ page: "/bli-med/:ukjent" });
    expect(pageInfo("/lang-hemmelig-demo-nokkel")).toEqual({ page: "/:ukjent" });
    expect(pageInfo("/tur/ola@eksempel.no")).toEqual({ page: "/tur/:ukjent" });
  });
});
