// Writes the IndexNow key file into the exported site (owner request:
// restore the verifiable key configuration, or say where the platform keeps it).
// The key is the public IndexNow key from the site's environment
// (INDEXNOW_KEY, listed in SHIPSITE_PUBLIC_NAMES — not a secret). IndexNow expects
// it served as /<key>.txt whose body is the key itself, so the file is generated
// on every build with the same bytes the platform holds.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const KEY = (
  process.env.INDEXNOW_KEY ??
  process.env.SHIPSITE_SECRET_INDEXNOW_KEY ??
  ""
).trim();
const outDir = path.resolve(process.argv[2] ?? "dist");

if (!/^[A-Za-z0-9-]{8,128}$/.test(KEY)) {
  // No key in this environment: ship no key file rather than a wrong one.
  console.log("emit-indexnow-key: no INDEXNOW_KEY in the environment, no key file written");
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, `${KEY}.txt`), KEY, "utf8");
console.log(`emit-indexnow-key: wrote ${KEY}.txt into ${path.relative(process.cwd(), outDir)}/`);
