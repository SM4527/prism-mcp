// Sets both version fields in server.json to package.json's version.
// Runs from the npm "version" lifecycle script, so `npm version <v>` keeps them in step.
import { readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const before = readFileSync("server.json", "utf8");
// Text replace keeps server.json's hand formatting.
const after = before.replace(/("version"\s*:\s*")[^"]*(")/g, `$1${version}$2`);

const server = JSON.parse(after);
const versions = [server.version, ...server.packages.map((p) => p.version)];
if (versions.some((v) => v !== version)) {
  console.error(`server.json version fields not all ${version}: ${versions.join(", ")}`);
  process.exit(1);
}
if (after !== before) writeFileSync("server.json", after);
console.log(`server.json version fields set to ${version}.`);
