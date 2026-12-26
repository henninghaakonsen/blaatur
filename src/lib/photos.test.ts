import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin, type Tables } from "@/test/fake-admin";

let tables: Tables;
let stored: string[];
let storageError: Error | null;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    ...fakeAdmin(tables),
    storage: { from: () => ({
      upload: async (path: string) => { if (!storageError) stored = [...stored, path]; return { error: storageError }; },
      remove: async (paths: string[]) => { if (!storageError) stored = stored.filter((p) => !paths.includes(p)); return { error: storageError }; },
    }) },
  }),
}));

const { cleanJpeg, removeDeletedPhotos, storePhoto, thumbnail } = await import("./photos");
const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#2862a6" } });

beforeEach(() => {
  for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  tables = { task_photos: [], photo_deletions: [] };
  stored = [];
  storageError = null;
});

describe("cleanJpeg", () => {
  it("fjerner posisjon og annen metadata, og snur bildet riktig vei", async () => {
    const input = await photo(400, 200).withExif({ IFD0: { Model: "Hemmelig" }, IFD3: { GPSLatitude: "59/1 54/1 0/1", GPSLatitudeRef: "N" } })
      .withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const meta = await sharp((await cleanJpeg(input))!).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 200, height: 400 });
    for (const k of ["exif", "xmp", "iptc", "icc", "orientation"] as const) expect(meta[k]).toBeUndefined();
  });

  it("skalerer ned store bilder", async () => {
    const meta = await sharp((await cleanJpeg(await photo(3200, 1600).jpeg().toBuffer()))!).metadata();
    expect([meta.width, meta.height]).toEqual([1600, 800]);
  });

  it("avviser andre filtyper og ødelagte bilder", async () => {
    expect(await cleanJpeg(await photo(10, 10).png().toBuffer())).toBeNull();
    expect(await cleanJpeg(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(await cleanJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0, 1, 2]))).toBeNull();
  });

  it("lager et lite, kvadratisk bilde til lista", async () => {
    const meta = await sharp(await thumbnail(await photo(800, 400).jpeg().toBuffer())).metadata();
    expect([meta.width, meta.height]).toEqual([240, 240]);
  });
});

describe("storePhoto", () => {
  const input = { tripId: "tur", taskId: "oppgave", userId: "meg", jpeg: Buffer.from("x") };
  it("lagrer ingen rad når filen ikke kom fram", async () => {
    storageError = new Error("nede");
    expect((await storePhoto(input)).error).toBe(storageError);
    expect(tables.task_photos).toEqual([]);
  });
});

describe("removeDeletedPhotos", () => {
  beforeEach(() => {
    stored = ["a.jpg", "b.jpg"];
    tables.photo_deletions = [{ path: "a.jpg", created_at: "1" }];
  });
  it("sletter filene i køen og tømmer den", async () => {
    expect(await removeDeletedPhotos()).toBe(1);
    expect(stored).toEqual(["b.jpg"]);
    expect(tables.photo_deletions).toEqual([]);
  });
  it("tømmer også en lang kø", async () => {
    tables.photo_deletions = Array.from({ length: 120 }, (_, i) => ({ path: `${i}.jpg`, created_at: String(i) }));
    expect(await removeDeletedPhotos()).toBe(120);
    expect(tables.photo_deletions).toEqual([]);
  });
  it("beholder køen når lagringen er nede, uten å kaste", async () => {
    storageError = new Error("nede");
    expect(await removeDeletedPhotos()).toBe(0);
    expect(tables.photo_deletions).toHaveLength(1);
  });
});
