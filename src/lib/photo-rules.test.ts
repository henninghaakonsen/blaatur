import { describe, expect, it } from "vitest";
import { fitWithin, isJpeg, PHOTO_MAX_BYTES, photoHint } from "./photo-rules";
import nextConfig from "../../next.config";

describe("fitWithin", () => {
  it("skalerer den lengste siden ned og beholder forholdet", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("forstørrer ikke små bilder, og gir aldri en side på 0", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10_000, 1, 1600)).toEqual({ width: 1600, height: 1 });
  });
});

describe("photoHint", () => {
  it("sier ingenting når bilde er valgfritt eller oppgaven er godkjent", () => {
    expect(photoHint({ rule: "manual" }, false, false)).toBeNull();
    expect(photoHint({ rule: "manual", photo_required: true }, true, true)).toBeNull();
  });
  it("sier hva som mangler", () => {
    expect(photoHint({ rule: "manual", photo_required: true }, false, false)).toMatch(/Legg til et bilde/);
    expect(photoHint({ rule: "workout", photo_required: true }, false, false)).toMatch(/Krever også et bilde/);
    expect(photoHint({ rule: "workout", photo_required: true }, false, true)).toMatch(/når treningen er i mål/);
  });
});

it("isJpeg kjenner igjen JPEG på innholdet, ikke navnet", () => {
  expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
  expect(isJpeg(new TextEncoder().encode("<svg/>"))).toBe(false);
  expect(isJpeg(new Uint8Array())).toBe(false);
});

it("opplastingsgrensen får plass i en server action", () => {
  expect(nextConfig.experimental?.serverActions?.bodySizeLimit).toBe("4mb");
  expect(PHOTO_MAX_BYTES).toBeLessThan(4 * 1024 * 1024 - 20_000);
});
