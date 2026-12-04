import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSignals } from "../src/signalprism/schema.js";
import { signalText, valuationText } from "../src/tools/signalprism/shared.js";

const signals = parseSignals(JSON.parse(readFileSync("tests/fixtures/signalprism-v0.3.0/signals.json", "utf8"))).signals;
const full = signals.find((s) => s.ticker === "ACMR")!;
const partial = signals.find((s) => s.enrichment?.status === "partial")!;

describe("valuation text", () => {
  it("shows every part for a full enrichment, rounded from the decimal strings", () => {
    expect(valuationText(full.enrichment)).toBe("P/E 14.0 now · 13.2 at buy · +3.9% vs 200-DMA · P/B 2.8");
    expect(signalText(full).split("\n")[1]).toBe("  P/E 14.0 now · 13.2 at buy · +3.9% vs 200-DMA · P/B 2.8");
  });

  it("shows only the parts that exist when the price half is missing", () => {
    expect(valuationText(partial.enrichment)).toMatch(/^P\/E \d+\.\d at buy$/);
    expect(signalText(partial).split("\n")).toHaveLength(2);
  });

  it("adds no line when enrichment is null, absent or all parts are null", () => {
    const allNull = { ...partial.enrichment!, pe_at_insider_price: null };
    expect(signalText({ ...full, enrichment: null })).not.toContain("\n");
    expect(signalText({ ...full, enrichment: undefined })).not.toContain("\n");
    expect(valuationText(allNull)).toBeNull();
  });

  it("rounds exactly and prints negatives and zero cleanly", () => {
    const e = { status: "ok", pe_ttm: "10.05", pct_vs_dma: "-2.2273" };
    expect(valuationText(e)).toBe("P/E 10.1 now · -2.2% vs 200-DMA");
    expect(valuationText({ status: "ok", pct_vs_dma: "-0.04" })).toBe("0.0% vs 200-DMA");
  });
});
