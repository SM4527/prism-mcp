// Captures test fixtures from FolioPrism's sample stack only.
import { mkdirSync, writeFileSync } from "node:fs";

const SAMPLE_BASE_URL = "http://127.0.0.1:8420";

const FIXTURES = [
  ["/api/analysis?mergeShareClasses=0", "tests/fixtures/analysis.json"],
  ["/api/drift", "tests/fixtures/drift.json"],
];

mkdirSync("tests/fixtures", { recursive: true });

for (const [path, file] of FIXTURES) {
  const response = await fetch(`${SAMPLE_BASE_URL}${path}`);
  if (!response.ok) throw new Error(`Sample stack returned HTTP ${response.status} for ${path}`);
  writeFileSync(file, `${JSON.stringify(await response.json(), null, 2)}\n`);
  console.log(`Wrote ${file} from the sample stack.`);
}
