export type Platform = "ios" | "android" | "desktop";

/** Hva slags enhet siden vises på, og om den er åpnet som installert app. Kan bare kalles i nettleseren. */
export function detectPlatform(): { platform: Platform; standalone: boolean; iosOtherBrowser: boolean } {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return { platform: ios ? "ios" : /Android/.test(ua) ? "android" : "desktop", standalone, iosOtherBrowser: ios && /CriOS|FxiOS|EdgiOS/.test(ua) };
}
