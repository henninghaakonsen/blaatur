// Lager oppstartsbildene for iPhone og oppstartssiden i public/oppstart/. Kjøres for hånd når ikonet eller skjermlisten endres.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import { IPHONE_SCREENS } from "../src/lib/startup-images.ts";

const OUT = new URL("../public/oppstart/", import.meta.url);
const SOURCE = new URL("../public/icons/icon-512.png", import.meta.url).pathname;
const ICON_SIZE = 112; // CSS-piksler, likt i bildene og på oppstartssiden

async function roundedIcon(size) {
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.225}"/></svg>`);
  const icon = await sharp(SOURCE).resize(size, size).ensureAlpha().png().toBuffer();
  return sharp(icon).composite([{ input: mask, blend: "dest-in" }]).png({ palette: true }).toBuffer();
}

for (const [width, height, ratio] of IPHONE_SCREENS) {
  const size = { width: width * ratio, height: height * ratio };
  await sharp({ create: { ...size, channels: 3, background: "#ffffff" } })
    .composite([{ input: await roundedIcon(ICON_SIZE * ratio), gravity: "center" }])
    .png({ palette: true })
    .toFile(new URL(`${size.width}x${size.height}.png`, OUT).pathname);
}

const icon = (await roundedIcon(ICON_SIZE * 3)).toString("base64");
await writeFile(new URL("start.html", OUT), `<!doctype html>
<html lang="nb">
<!-- Laget av scripts/oppstartsbilder.mjs. Vises av sw.js mens forsiden hentes. -->
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<title>Blåtur</title>
<style>
html { background: #fff; }
img { position: fixed; left: 50%; top: 50%; width: ${ICON_SIZE}px; height: ${ICON_SIZE}px; transform: translate(-50%, -50%); }
</style>
</head>
<body>
<img alt="Blåtur åpnes" src="data:image/png;base64,${icon}">
<script>
// Siden starter under statuslinjen. Regn fra skjermens midte, så ikonet står likt som i oppstartsbildet.
if (screen.height > innerHeight) document.querySelector("img").style.top = innerHeight - screen.height / 2 + "px";
// Vent til ikonet er tegnet. Nettleseren lar det stå til forsiden er klar. Tidsuret tar over hvis ingenting tegnes.
let opened = false;
function openApp() { if (!opened) { opened = true; location.replace("/?apnet=1"); } }
requestAnimationFrame(() => setTimeout(openApp));
setTimeout(openApp, 300);
</script>
</body>
</html>
`);
