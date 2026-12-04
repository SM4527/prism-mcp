import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseSignals, parseTicker } from "../src/signalprism/schema.js";
import { clusterText, ownSharesText, roleText, signalText, valuationText } from "../src/tools/signalprism/shared.js";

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

const synthetic = () => JSON.parse(readFileSync("tests/fixtures/signalprism-synthetic/signals.json", "utf8"));

describe("open-ended and missing enrichment values", () => {
  it("parses a live price source, a fund without fundamentals, a failed enrichment and a multi-ticker company", () => {
    const parsed = parseSignals(synthetic()).signals;
    expect(parsed.map((s) => s.ticker)).toEqual(["ZZAA", "ZZFD", "ZZER", "ZZLN, ZZLN-B"]);
    expect(parsed[0].enrichment?.price_source).toBe("tiingo");
    expect(parsed[1].enrichment?.equity_includes_nci).toBeNull();
    expect(parsed[2].enrichment?.status).toBe("error");
  });

  it("shows only the price half for a fund and a reason for a failed enrichment", () => {
    const [, fund, failed] = parseSignals(synthetic()).signals;
    expect(valuationText(fund.enrichment)).toBe("+2.6% vs 200-DMA");
    expect(signalText(failed).split("\n")[1]).toBe("  Valuation: not computed — price provider error");
  });

  it("sets an enrichment of the wrong shape to null, keeps the signal and warns with the path only", () => {
    const raw = synthetic();
    raw.signals[0].enrichment.close = 12345;
    const warn = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const parsed = parseSignals(raw).signals;
    expect(parsed).toHaveLength(4);
    expect(parsed[0].enrichment).toBeNull();
    expect(parsed[1].enrichment).not.toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toBe("SignalPrism signals: enrichment set to null, unexpected shape at signals.0.enrichment.close");
    warn.mockRestore();
  });

  it("does the same for the ticker response", () => {
    const raw = { ...JSON.parse(readFileSync("tests/fixtures/signalprism-v0.3.0/ticker-GSBD.json", "utf8")) };
    raw.signals[0].enrichment.status = 5;
    const warn = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(parseTicker(raw).signals[0].enrichment).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("still fails the call when a non-enrichment field is wrong", () => {
    const raw = synthetic();
    raw.signals[0].score = "high";
    expect(() => parseSignals(raw)).toThrow(/signals\.0\.score/);
  });
});

describe("negative EPS", () => {
  const [negative] = parseSignals(JSON.parse(readFileSync("tests/fixtures/signalprism-synthetic/negative-eps.json", "utf8"))).signals;

  it("says P/E is not meaningful and keeps the other parts", () => {
    expect(valuationText(negative.enrichment)).toBe("P/E n/m (negative EPS) · -2.2% vs 200-DMA · P/B 2.3");
    expect(signalText(negative).split("\n")[1]).toBe("  P/E n/m (negative EPS) · -2.2% vs 200-DMA · P/B 2.3");
  });

  it("also applies on zero EPS or on the reason alone", () => {
    const e = negative.enrichment!;
    expect(valuationText({ ...e, eps_ttm: "0", null_reasons: {} })).toContain("P/E n/m (negative EPS)");
    expect(valuationText({ ...e, eps_ttm: null, null_reasons: { pe_ttm: "eps_not_meaningful" } })).toContain("P/E n/m (negative EPS)");
  });

  it("adds nothing when P/E is missing for another reason", () => {
    const e = { ...negative.enrichment!, eps_ttm: "1.25", null_reasons: { pe_ttm: "no_price" } };
    expect(valuationText(e)).toBe("-2.2% vs 200-DMA · P/B 2.3");
  });

  it("does not replace a P/E that exists", () => {
    const e = { ...negative.enrichment!, eps_ttm: "1.25", pe_at_insider_price: "12", null_reasons: {} };
    expect(valuationText(e)).toBe("P/E 12.0 at buy · -2.2% vs 200-DMA · P/B 2.3");
  });
});

describe("holdings label", () => {
  it("labels the percentage as holdings, not a return", () => {
    expect(signalText({ ...full, new_position: false, pct_increase: "16" })).toContain("holdings +16.0%");
    expect(signalText({ ...full, new_position: true })).toContain("New position");
  });
});

const second = (s: Parameters<typeof signalText>[0]) => signalText(s).split("\n")[1];
const withReasons = (reasons: Record<string, string>) => ({
  ...full,
  enrichment: { status: "partial", null_reasons: reasons },
});

describe("valuation line when nothing was computed", () => {
  it("explains a fund with no SEC facts and no price", () => {
    const s = withReasons({ eps_ttm: "no_sec_facts", pe_ttm: "no_sec_facts", close: "no_price" });
    expect(second(s)).toBe(
      "  Valuation: not computed — SEC has no financial data for this issuer (common for funds); no price lookup (filed outside the price window)",
    );
  });

  it("explains a foreign issuer", () => {
    expect(second(withReasons({ pe_ttm: "foreign_filer_unsupported" }))).toBe("  Valuation: not computed — foreign issuer, financials not supported");
  });

  it("explains a missing ticker", () => {
    expect(second(withReasons({ close: "no_ticker" }))).toBe("  Valuation: not computed — no ticker to look up");
  });

  it("explains non-positive EPS when it is the only reason", () => {
    expect(second(withReasons({ pe_ttm: "eps_not_meaningful" }))).toBe("  P/E n/m (negative EPS)");
  });

  it("says only not computed for an unknown code or no reasons", () => {
    expect(second(withReasons({ pe_ttm: "something_new" }))).toBe("  Valuation: not computed");
    expect(second(withReasons({}))).toBe("  Valuation: not computed");
  });

  it("says plan purchase when enrichment is null and a plan badge is set", () => {
    expect(second({ ...full, enrichment: null, badges: ["plan:10b5-1"] })).toBe("  Valuation: not computed (plan purchase)");
  });

  it("adds no line when enrichment is null and it is not a plan purchase", () => {
    expect(signalText({ ...full, enrichment: null, badges: [] })).not.toContain("\n");
  });

  it("keeps the existing line when values exist", () => {
    expect(second(full)).toBe("  P/E 14.0 now · 13.2 at buy · +3.9% vs 200-DMA · P/B 2.8");
  });
});

describe("whose shares and which role", () => {
  it("says the insider bought the issuer's own shares", () => {
    expect(ownSharesText("FMN")).toBe("insider buys of FMN's own shares");
    expect(signalText(full).split("\n")[0]).toContain("ACMR (ACME ROBOTICS CORP): insider buys of ACMR's own shares; ");
  });

  it("writes roles as words in signals and clusters, and keeps unknown codes", () => {
    expect(roleText("HOLDER_10PCT")).toBe("10% owner");
    expect(roleText("OTHER_OFFICER")).toBe("officer");
    expect(roleText("CEO")).toBe("CEO");
    expect(roleText("NEW_ROLE")).toBe("NEW_ROLE");
    expect(signalText({ ...full, role: "HOLDER_10PCT" })).toContain(", 10% owner, bought");
    const cluster = {
      ticker: "FMN", company: "X", insider_count: 2, total_value_usd: "1000", window_start: "a", window_end: "b", held_via: null,
      members: [{ insider: "A", role: "OTHER_OFFICER", value_usd: "500", txn_date: "a" }],
    };
    expect(clusterText(cluster as Parameters<typeof clusterText>[0])).toContain("insiders bought FMN's own shares for $1,000");
    expect(clusterText(cluster as Parameters<typeof clusterText>[0])).toContain("(officer, $500)");
  });
});
