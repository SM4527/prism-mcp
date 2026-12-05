import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FormatMismatchError } from "../src/http.js";
import { parseClusters, parseSignals, parseStatus, parseTicker } from "../src/signalprism/schema.js";

const fixture = (name: string): unknown => JSON.parse(readFileSync(`fixtures/signalprism/${name}.json`, "utf8"));

describe("SignalPrism schema", () => {
  it.each([
    ["status", parseStatus],
    ["signals", parseSignals],
    ["signals-with-plan", parseSignals],
    ["clusters", parseClusters],
    ["ticker-GSBD", parseTicker],
    ["ticker-HLCM", parseTicker],
    ["ticker-ACMR", parseTicker],
    ["ticker-AAPL", parseTicker],
  ] as const)("parses the %s fixture", (name, parse) => {
    expect(() => parse(fixture(name))).not.toThrow();
  });

  it("keeps the 0.3.2 round-trip fields", () => {
    const r = parseTicker(fixture("ticker-HLCM"));
    expect(r.round_trip_count).toBe(1);
    expect(r.signals[0]).toMatchObject({ round_trip: true, sold_same_day_shares: "50000" });
  });

  it("accepts a role SignalPrism may add later", () => {
    const raw = fixture("signals") as { signals: { role: string }[] };
    raw.signals[0].role = "FUTURE_ROLE";
    expect(parseSignals(raw).signals[0].role).toBe("FUTURE_ROLE");
  });

  it("rejects a wrong shape with the failing path", () => {
    const raw = fixture("signals") as { signals: { score: unknown }[] };
    raw.signals[0].score = "high";
    expect(() => parseSignals(raw)).toThrow(new FormatMismatchError("Could not read SignalPrism data (format mismatch; prism-mcp may need an update)"));
  });

  it("rejects a field the contract does not have", () => {
    expect(() => parseStatus({ ...(fixture("status") as object), extra: 1 })).toThrow("Could not read SignalPrism data (format mismatch; prism-mcp may need an update)");
  });
});

const v030 = (name: string): { signals: { ticker: string; enrichment?: Record<string, unknown> | null }[] } =>
  JSON.parse(readFileSync(`tests/fixtures/signalprism-v0.3.0/${name}.json`, "utf8"));

describe("SignalPrism 0.3.0 enrichment", () => {
  it.each([
    ["signals", parseSignals],
    ["signals-with-plan", parseSignals],
    ["ticker-GSBD", parseTicker],
  ] as const)("parses the 0.3.0 %s fixture", (name, parse) => {
    expect(() => parse(v030(name))).not.toThrow();
  });

  it("keeps a full enrichment unchanged, values as strings", () => {
    const raw = v030("signals");
    const full = raw.signals.find((s) => s.enrichment?.status === "ok")!;
    const parsed = parseSignals(raw).signals.find((s) => s.ticker === full.ticker && s.enrichment?.status === "ok");
    expect(parsed?.enrichment).toEqual(full.enrichment);
    expect(parsed?.enrichment?.pe_ttm).toBeTypeOf("string");
  });

  it("accepts enrichment null", () => {
    const raw = v030("signals");
    raw.signals[0].enrichment = null;
    expect(parseSignals(raw).signals[0].enrichment).toBeNull();
  });

  it("accepts a partial enrichment without the price half", () => {
    const partial = parseSignals(v030("signals")).signals.find((s) => s.enrichment?.status === "partial")!.enrichment!;
    expect(partial.close).toBeNull();
    expect(partial.pe_ttm).toBeNull();
    expect(partial.pe_at_insider_price).toBeTypeOf("string");
    expect(partial.null_reasons?.pe_ttm).toBe("price_unavailable");
  });

  it("accepts a field SignalPrism may add later", () => {
    const raw = v030("signals");
    raw.signals[0].enrichment!.future_field = "1.5";
    expect(parseSignals(raw).signals[0].enrichment?.future_field).toBe("1.5");
  });
});
