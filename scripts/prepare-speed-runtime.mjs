// Pin the Web Audio runtime to package-lock.json and serve it on our own origin.
import { copyFile, mkdir, readFile } from 'node:fs/promises';
const pkg = JSON.parse(await readFile(new URL('../node_modules/signalsmith-stretch/package.json', import.meta.url)));
if (pkg.version !== '1.3.2' || pkg.license !== 'MIT') throw new Error('Review Signalsmith version and license before updating the runtime.');
const target = new URL('../public/vendor/signalsmith-stretch-1.3.2/', import.meta.url);
await mkdir(target, { recursive: true });
await copyFile(new URL('../node_modules/signalsmith-stretch/SignalsmithStretch.mjs', import.meta.url), new URL('SignalsmithStretch.mjs', target));
