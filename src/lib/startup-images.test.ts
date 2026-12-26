import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { startupImages } from "./startup-images";

describe("oppstartsbilder", () => {
  it.each(startupImages)("$url finnes og har nøyaktig skjermens størrelse", async ({ url, media }) => {
    const [width, height, ratio] = [...media.matchAll(/: (\d+)/g)].map((m) => Number(m[1]));
    const image = await sharp(readFileSync(`public${url}`)).metadata();
    expect([image.width, image.height]).toEqual([width * ratio, height * ratio]);
  });
});
