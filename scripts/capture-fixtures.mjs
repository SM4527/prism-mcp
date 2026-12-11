// Captures test fixtures from the FolioPrism and SignalPrism sample stacks only. Optional argument: folioprism or signalprism.
import { mkdirSync, writeFileSync } from "node:fs";

const FOLIOPRISM = "http://127.0.0.1:8420";
const SIGNALPRISM = "http://127.0.0.1:8500";
const M10 = "fixtures/signalprism/m10";
const INVESTOR_SLUGS = ["sample-activist", "icahn", "pershing-square"];

for (const base of [FOLIOPRISM, SIGNALPRISM]) {
  if (!["127.0.0.1:8420", "127.0.0.1:8500"].includes(new URL(base).host)) throw new Error(`Not a sample stack: ${base}`);
}

const FIXTURES = [
  [FOLIOPRISM, "/api/analysis?mergeShareClasses=0", "tests/fixtures/analysis.json"],
  [FOLIOPRISM, "/api/drift", "tests/fixtures/drift.json"],
  [SIGNALPRISM, "/api/mcp/status", `${M10}/status.json`],
  [SIGNALPRISM, "/api/mcp/signals?days=400", `${M10}/signals.json`],
  [SIGNALPRISM, "/api/mcp/signals?days=400&includePlan=true", `${M10}/signals-with-plan.json`],
  [SIGNALPRISM, "/api/mcp/signals?days=400&source=all", `${M10}/signals-all-sources.json`],
  [SIGNALPRISM, "/api/mcp/clusters?days=400", `${M10}/clusters.json`],
  [SIGNALPRISM, "/api/mcp/investors?days=400", `${M10}/investors.json`],
  ...INVESTOR_SLUGS.map((slug) => [SIGNALPRISM, `/api/mcp/investor/${slug}`, `${M10}/investor-${slug}.json`]),
  [SIGNALPRISM, "/api/mcp/ticker/BFLD", `${M10}/ticker-BFLD.json`],
  [SIGNALPRISM, "/api/mcp/ticker/SMPLX?source=all", `${M10}/ticker-SMPLX.json`],
];

mkdirSync("tests/fixtures", { recursive: true });
mkdirSync(M10, { recursive: true });

const only = process.argv[2];
for (const [base, path, file] of FIXTURES) {
  if (only && base !== (only === "signalprism" ? SIGNALPRISM : FOLIOPRISM)) continue;
  const response = await fetch(`${base}${path}`);
  if (!response.ok) throw new Error(`Sample stack returned HTTP ${response.status} for ${path}`);
  writeFileSync(file, `${JSON.stringify(await response.json(), null, 2)}\n`);
  console.log(`Wrote ${file} from the sample stack.`);
}
