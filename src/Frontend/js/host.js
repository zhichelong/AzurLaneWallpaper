const params = new URLSearchParams(location.search);

export const DEFAULT_WALLPAPER = "default";

function cleanId(value) {
  const id = String(value || "").trim();
  if (!id || id === "default") return DEFAULT_WALLPAPER;
  if (!/^[A-Za-z0-9_.-]+$/.test(id)) throw new Error("Invalid wallpaper id: " + id);
  return id;
}

export const host = window.__HOST__ || {
  mode: "standalone",
  wallpaperId: DEFAULT_WALLPAPER,
  version: "1.2.2",
  cacheDirectory: "",
  frontendDirectory: "",
  debug: false
};

export const wallpaperId = host.resource?.name || cleanId(host.wallpaperId || params.get("wallpaper-id"));
export const isLively = host.mode === "lively";
export const isDebug = Boolean(host.debug) || params.has("debug");
export const isTest = Boolean(host.test) || params.has("test");
export const forceGuide = params.has("guide");
export const wantCdP = params.has("cdp");

export const wallpaperRoot = host.resource?.rootUrl || `assets/Wallpapers/${wallpaperId}/`;
export const wallpaperUrl = `${wallpaperRoot}wallpaper.json`;
export const model3Url = new URL(host.resource?.modelFile || 'model3.json', new URL(wallpaperRoot,location.href)).href;
export const interactionsUrl = `${wallpaperRoot}interactions.json`;
export const hitMapUrl = `${wallpaperRoot}hits.json`;

export function applyBodyMode() {
  document.body.classList.toggle("mode-lively", isLively);
  document.body.classList.toggle("mode-standalone", !isLively);
  const badge = document.getElementById("modeBadge");
  if (badge) badge.textContent = isLively ? "LIVELY" : "STANDALONE";
}
