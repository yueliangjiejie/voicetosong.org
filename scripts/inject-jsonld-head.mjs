// Writes each page's structured data (the JSON-LD graph components/
// PageRenderer.tsx renders, one @graph per page) into the built <head> as a
// real <script type="application/ld+json"> element.
//
// Why postbuild: authored JSX may not carry a <script> element (code
// admission: interactivity comes from the site's own components), so the
// renderer emits the graph as
//   <meta name="shipsite-page-graph" content="<JSON, HTML-escaped>">
// and this step replaces that marker with the script element in every
// exported page. The graph itself is still the renderer's (same data, one
// source); only the element is written here, the way
// scripts/inject-adsense-head.mjs writes the AdSense tag.
//
// Runs right after inject-adsense-head.mjs in the postbuild chain, so the
// CSP manifest that follows hashes the finished page. A <script type=
// "application/ld+json"> is inert data, which CSP script-src does not govern,
// so it needs no hash of its own.
//
// The injected content is then verified on every exported page: each
// application/ld+json block is parsed with JSON.parse, and a page whose
// block cannot parse names its path in the output and fails the build
// (non-zero exit), so structured data a crawler rejects cannot ship again:
// Search Console reported "Missing '}' or object member name" on /sped-up/
// and /change-audio-speed/ while this step left numeric references such as
// &#x27; undecoded in the JSON.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const MARKER =
  /<meta(?=[^>]*\bname="shipsite-page-graph")(?=[^>]*\bcontent="([^"]*)")[^>]*\/?>\s*/gi;

const LD_JSON = /<script(?=[^>]*\btype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/gi;

// The named references the attribute escaping emits (&amp; &lt; &gt; &quot;)
// and the common content ones: the full HTML 4.01 Latin-1 and
// special-character sets. Every numeric reference — decimal like &#39; or
// hexadecimal like &#x27;, &#34; and &#x2F; — decodes below for any code
// point, so no numeric form can stay behind. A named reference outside the
// table stays as written, the way a browser leaves an unknown one in an
// attribute.
const NAMED_ENTITIES = {
  // Markup-significant, with the legacy uppercase forms.
  quot: "\"", QUOT: "\"", amp: "&", AMP: "&",
  lt: "<", LT: "<", gt: ">", GT: ">", apos: "'",
  // Latin-1 punctuation and symbols.
  nbsp: "\u00a0", iexcl: "\u00a1", cent: "\u00a2", pound: "\u00a3",
  curren: "\u00a4", yen: "\u00a5", brvbar: "\u00a6", sect: "\u00a7",
  uml: "\u00a8", copy: "\u00a9", ordf: "\u00aa", laquo: "\u00ab",
  not: "\u00ac", shy: "\u00ad", reg: "\u00ae", macr: "\u00af",
  deg: "\u00b0", plusmn: "\u00b1", sup2: "\u00b2", sup3: "\u00b3",
  acute: "\u00b4", micro: "\u00b5", para: "\u00b6", middot: "\u00b7",
  cedil: "\u00b8", sup1: "\u00b9", ordm: "\u00ba", raquo: "\u00bb",
  frac14: "\u00bc", frac12: "\u00bd", frac34: "\u00be", iquest: "\u00bf",
  // Latin-1 letters.
  Agrave: "\u00c0", Aacute: "\u00c1", Acirc: "\u00c2", Atilde: "\u00c3",
  Auml: "\u00c4", Aring: "\u00c5", AElig: "\u00c6", Ccedil: "\u00c7",
  Egrave: "\u00c8", Eacute: "\u00c9", Ecirc: "\u00ca", Euml: "\u00cb",
  Igrave: "\u00cc", Iacute: "\u00cd", Icirc: "\u00ce", Iuml: "\u00cf",
  ETH: "\u00d0", Ntilde: "\u00d1", Ograve: "\u00d2", Oacute: "\u00d3",
  Ocirc: "\u00d4", Otilde: "\u00d5", Ouml: "\u00d6", times: "\u00d7",
  Oslash: "\u00d8", Ugrave: "\u00d9", Uacute: "\u00da", Ucirc: "\u00db",
  Uuml: "\u00dc", Yacute: "\u00dd", THORN: "\u00de", szlig: "\u00df",
  agrave: "\u00e0", aacute: "\u00e1", acirc: "\u00e2", atilde: "\u00e3",
  auml: "\u00e4", aring: "\u00e5", aelig: "\u00e6", ccedil: "\u00e7",
  egrave: "\u00e8", eacute: "\u00e9", ecirc: "\u00ea", euml: "\u00eb",
  igrave: "\u00ec", iacute: "\u00ed", icirc: "\u00ee", iuml: "\u00ef",
  eth: "\u00f0", ntilde: "\u00f1", ograve: "\u00f2", oacute: "\u00f3",
  ocirc: "\u00f4", otilde: "\u00f5", ouml: "\u00f6", divide: "\u00f7",
  oslash: "\u00f8", ugrave: "\u00f9", uacute: "\u00fa", ucirc: "\u00fb",
  uuml: "\u00fc", yacute: "\u00fd", thorn: "\u00fe", yuml: "\u00ff",
  // Latin Extended-A specials and the punctuation and symbol set.
  OElig: "\u0152", oelig: "\u0153", Scaron: "\u0160", scaron: "\u0161",
  Yuml: "\u0178", fnof: "\u0192", circ: "\u02c6", tilde: "\u02dc",
  ensp: "\u2002", emsp: "\u2003", thinsp: "\u2009", zwnj: "\u200c",
  zwj: "\u200d", lrm: "\u200e", rlm: "\u200f", ndash: "\u2013",
  mdash: "\u2014", lsquo: "\u2018", rsquo: "\u2019", sbquo: "\u201a",
  ldquo: "\u201c", rdquo: "\u201d", bdquo: "\u201e", dagger: "\u2020",
  Dagger: "\u2021", bull: "\u2022", hellip: "\u2026", permil: "\u2030",
  prime: "\u2032", Prime: "\u2033", lsaquo: "\u2039", rsaquo: "\u203a",
  oline: "\u203e", frasl: "\u2044", euro: "\u20ac", trade: "\u2122",
};

// One decoding pass, so a decoded ampersand is never decoded again:
// "&amp;quot;" stays "&quot;" and "&amp;#x27;" stays "&#x27;", the same
// single decode a browser applies to an attribute value.
const decodeHtmlEntities = (value) =>
  value.replace(
    /&(?:#[xX]([0-9a-f]+);|#([0-9]+);|([a-z][a-z0-9]*);)/gi,
    (match, hex, decimal, name) => {
      if (hex !== undefined || decimal !== undefined) {
        const codePoint = Number.parseInt(hex ?? decimal, hex !== undefined ? 16 : 10);
        // Outside the range HTML defines — and for NUL and surrogates — a
        // numeric reference parses to U+FFFD.
        if (codePoint === 0 || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
          return "\uFFFD";
        }
        return String.fromCodePoint(codePoint);
      }
      const decoded = NAMED_ENTITIES[name];
      return decoded === undefined ? match : decoded;
    },
  );

/** Replaces the graph marker in one HTML document with the ld+json script. */
export function injectJsonLd(html) {
  let count = 0;
  const out = html.replace(MARKER, (_match, encoded) => {
    // Decode every reference first; then keep "<" out of the script's raw
    // text as \u003c so "</script>" cannot close the element early.
    const json = decodeHtmlEntities(encoded ?? "").replace(/</g, "\\u003c");
    if (!json) return "";
    count += 1;
    return `<script type="application/ld+json">${json}</script>`;
  });
  return { html: out, count };
}

/** Parses every application/ld+json block in one document; one entry per block JSON.parse rejects. */
export function validateJsonLd(html) {
  const failures = [];
  for (const match of html.matchAll(LD_JSON)) {
    try {
      JSON.parse(match[1]);
    } catch (error) {
      failures.push({ message: error instanceof Error ? error.message : String(error) });
    }
  }
  return failures;
}

/** Injects into and validates every .html under `distDir`; returns what was written and what failed. */
export function injectAndValidateJsonLd(distDir = "dist") {
  const touched = [];
  const failures = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const entry = join(folder, name);
      if (statSync(entry).isDirectory()) walk(entry);
      else if (name.endsWith(".html")) {
        const html = readFileSync(entry, "utf8");
        const result = injectJsonLd(html);
        if (result.html !== html) {
          writeFileSync(entry, result.html);
          touched.push(entry);
        }
        // The page is checked as it will ship, whether or not it changed.
        for (const failure of validateJsonLd(result.html)) {
          failures.push({ path: entry, ...failure });
        }
      }
    }
  };
  if (statSync(distDir).isDirectory()) walk(distDir);
  return { touched, failures };
}

/** Walks `distDir`, rewrites every .html file; returns the files touched. */
export function injectJsonLdEverywhere(distDir = "dist") {
  return injectAndValidateJsonLd(distDir).touched;
}

if (process.argv[1] && /inject-jsonld-head\.mjs$/.test(process.argv[1])) {
  const { touched, failures } = injectAndValidateJsonLd(process.argv[2] ?? "dist");
  console.log(`inject-jsonld-head: ${touched.length} pages carry their JSON-LD graph`);
  if (failures.length) {
    console.error(
      `inject-jsonld-head: ${failures.length} application/ld+json block(s) failed JSON.parse; failing the build:`,
    );
    for (const failure of failures) {
      console.error(`  ${failure.path}: ${failure.message}`);
    }
    process.exitCode = 1;
  }
}
