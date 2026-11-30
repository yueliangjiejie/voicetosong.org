import rawManifest from "./static-assets.json";

// The site's recipe (components/native/recipe-styles.ts), served as a cached
// file instead of inline text. scripts/emit-static-assets.mjs writes it
// before `next build` to public/__shipsite/static/<name>.<hash>.<ext> and
// lists it here by the hash of its exact text. Inlined, a sheet rode every
// page three times (in <head>, then twice in the React data: the page's tree
// and the 404 boundary's; Beat Maker, claude-seo audit, 2026-11-18).
//
// The hashed file is linked when the text being rendered hashes to a listed
// file; a stale or missing list (a dev server just after an edit to the
// sheet) falls back to the stable unhashed copy emit-static-assets.mjs
// writes beside it. Pages never inline a stylesheet: js_admission refuses
// raw-HTML injection in authored code.
const manifest = rawManifest as Record<string, string>;

/** Two FNV-1a passes over the UTF-16 code units; must equal shipsiteAssetHash in scripts/emit-static-assets.mjs. */
export function staticAssetHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

/** The cached file holding exactly `text`, or null when there is none. */
export function staticAssetHref(text: string | null | undefined): string | null {
  if (!text) return null;
  const href = manifest[staticAssetHash(text)];
  return typeof href === "string" && href.startsWith("/__shipsite/static/") ? href : null;
}

/** The stylesheet's URL: the hashed cached file, or the stable copy the emit script writes beside it. */
export function stylesheetHref(text: string | null | undefined): string {
  return staticAssetHref(text) ?? "/__shipsite/static/recipe.css";
}
