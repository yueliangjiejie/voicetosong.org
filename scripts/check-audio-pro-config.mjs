import { audioProReadiness } from '../backend/audio-pro-readiness.mjs';
const report = audioProReadiness(process.env);
console.log(JSON.stringify(report,null,2));
if (report.missing.length) process.exitCode=2;
