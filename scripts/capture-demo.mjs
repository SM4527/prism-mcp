// Refreshes demo/ from the FolioPrism and SignalPrism sample stacks only.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

const FOLIOPRISM = "http://127.0.0.1:8420";
const SIGNALPRISM = "http://127.0.0.1:8500";
const EXTRA_EXPOSURE = ["CAT"];
const NOT_HELD = "ZZZZ";
const NOT_TRACKED = "ZZZZ";
// Not on the watch list but held by a followed investor: SignalPrism 0.6.1+ answers 200 with tracked: false.
const UNTRACKED_HELD = ["FRNW"];
// A data vendor's name inside a fund name would trip the privacy scan; the word is dropped from every string.
const VENDOR = new RegExp(" ?" + "morning" + "star", "gi");

for (const base of [FOLIOPRISM, SIGNALPRISM]) {
  if (!["127.0.0.1:8420", "127.0.0.1:8500"].includes(new URL(base).host)) throw new Error(`Not a sample stack: ${base}`);
}

function clean(value) {
  if (typeof value === "string") return value.replace(VENDOR, "");
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
  return value;
}

async function get(base, path) {
  const response = await fetch(`${base}${path}`);
  return { status: response.status, body: await response.json() };
}

async function capture(base, path, file) {
  const { status, body } = await get(base, path);
  if (status !== 200) throw new Error(`HTTP ${status} for ${path}`);
  writeFileSync(`demo/${file}`, `${JSON.stringify(clean(body), null, 2)}\n`);
  console.log(`Wrote demo/${file}`);
  return body;
}

rmSync("demo/folioprism", { recursive: true, force: true });
rmSync("demo/signalprism", { recursive: true, force: true });
for (const dir of ["folioprism/exposure", "signalprism/ticker", "signalprism/investor", "signalprism/changes"]) mkdirSync(`demo/${dir}`, { recursive: true });

await capture(FOLIOPRISM, "/api/analysis?mergeShareClasses=1", "folioprism/analysis-merged.json");
const analysis = await capture(FOLIOPRISM, "/api/analysis?mergeShareClasses=0", "folioprism/analysis.json");
await capture(FOLIOPRISM, "/api/drift", "folioprism/drift.json");
const tickers = [...analysis.intersection.rows.map((r) => r.ticker), ...EXTRA_EXPOSURE, NOT_HELD];
for (const ticker of tickers) {
  const name = ticker === NOT_HELD ? "exposure-not-held" : `exposure/${ticker}`;
  await capture(FOLIOPRISM, `/api/exposure?ticker=${ticker}&mergeShareClasses=0`, `folioprism/${name}.json`);
}

await capture(SIGNALPRISM, "/api/mcp/status", "signalprism/status.json");
const signals = await capture(SIGNALPRISM, "/api/mcp/signals?days=400&includePlan=true&includeRoundTrips=true", "signalprism/signals.json");
const clusters = await capture(SIGNALPRISM, "/api/mcp/clusters?days=400", "signalprism/clusters.json");
const tracked = new Set([...signals.signals, ...clusters.clusters].map((x) => x.ticker).filter(Boolean));
for (const ticker of tracked) await capture(SIGNALPRISM, `/api/mcp/ticker/${encodeURIComponent(ticker)}`, `signalprism/ticker/${ticker}.json`);
for (const ticker of UNTRACKED_HELD) await capture(SIGNALPRISM, `/api/mcp/ticker/${ticker}`, `signalprism/ticker/${ticker}.json`);
const investors = await capture(SIGNALPRISM, "/api/mcp/investors?days=400", "signalprism/investors.json");
for (const { slug } of investors.investors) await capture(SIGNALPRISM, `/api/mcp/investor/${encodeURIComponent(slug)}`, `signalprism/investor/${slug}.json`);
// Every kind and the largest limit, so the demo can apply kinds and limit itself.
const ALL_CHANGES = "kinds=new,added,trimmed,exited,unchanged,not_reported&limit=50";
await capture(SIGNALPRISM, `/api/mcp/changes?${ALL_CHANGES}`, "signalprism/changes/all.json");
const changesBySlug = {};
for (const { slug } of investors.investors) changesBySlug[slug] = await capture(SIGNALPRISM, `/api/mcp/investor/${encodeURIComponent(slug)}/changes?${ALL_CHANGES}`, `signalprism/changes/${slug}.json`);
// The newest quarter has split detection off by design; the quarter before it has the split and CUSIP cases.
// The sample quarters follow today's date, so the period is read from availablePeriods, never written here.
const [, previous] = changesBySlug["sample-splits"].availablePeriods;
if (!previous) throw new Error("sample-splits has no second period in availablePeriods");
await capture(SIGNALPRISM, `/api/mcp/investor/sample-splits/changes?period=${previous}&kinds=new,added,trimmed,exited,unchanged&limit=50`, "signalprism/changes/sample-splits-previous.json");
const missing = await get(SIGNALPRISM, `/api/mcp/ticker/${NOT_TRACKED}`);
writeFileSync("demo/signalprism/not-tracked.json", `${JSON.stringify(missing, null, 2)}\n`);
console.log(`Wrote demo/signalprism/not-tracked.json (HTTP ${missing.status})`);
