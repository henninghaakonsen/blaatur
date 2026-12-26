/**
 * iPhone-skjermer i stående format: bredde og høyde i CSS-piksler, og skjermtetthet.
 * iOS viser bare et oppstartsbilde som passer skjermen nøyaktig, ellers er skjermen hvit til appen er lastet.
 * Ny størrelse: legg den til her og kjør `node scripts/oppstartsbilder.mjs`.
 */
export const IPHONE_SCREENS = [
  [440, 956, 3], // 16, 17 og 18 Pro Max
  [430, 932, 3], // 14 og 15 Pro Max, 15 og 16 Plus
  [428, 926, 3], // 12 og 13 Pro Max, 14 Plus
  [420, 912, 3], // Air
  [402, 874, 3], // 16, 17 og 18 Pro, 17
  [393, 852, 3], // 14 og 15 Pro, 15, 16
  [390, 844, 3], // 12, 13, 14, 16e, 17e
  [375, 812, 3], // X, XS, 11 Pro, 12 og 13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [375, 667, 2], // SE
] as const;

export const startupImages = IPHONE_SCREENS.map(([width, height, ratio]) => ({
  url: `/oppstart/${width * ratio}x${height * ratio}.png`,
  media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`,
}));
