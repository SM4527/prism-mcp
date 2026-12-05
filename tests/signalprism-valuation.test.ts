import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseSignals, parseTicker } from "../src/signalprism/schema.js";
import { clusterText, ownSharesText, REASON_TEXT, roleText, signalText, valuationText } from "../src/tools/signalprism/shared.js";

const signals = parseSignals(JSON.parse(readFileSync("tests/fixtures/signalprism-v0.3.0/signals.json", "utf8"))).signals;
const full = signals.find((s) => s.ticker === "ACMR")!;
const partial = signals.find((s) => s.enrichment?.status === "partial")!;

describe("valuation text", () => {
  it("shows every part for a full enrichment, rounded from the decimal strings", () => {
    expect(valuationText(full.enrichment)).toBe("P/E 14.0 (13.2 at filing); price 3.9% above its 200-day average; P/B 2.8");
    expect(signalText(full).split("\n")[1]).toBe("  P/E 14.0 (13.2 at filing); price 3.9% above its 200-day average; P/B 2.8");
  });

  it("shows only the parts that exist when the price half is missing", () => {
    expect(valuationText(partial.enrichment)).toMatch(/^P\/E \d+\.\d at filing$/);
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
    expect(valuationText(e)).toBe("P/E 10.1; price 2.2% below its 200-day average");
    expect(valuationText({ status: "ok", pct_vs_dma: "-0.04" })).toBe("price at its 200-day average");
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
    expect(valuationText(fund.enrichment)).toBe("price 2.6% above its 200-day average");
    expect(signalText(failed).split("\n")[1]).toBe("  Valuation: not computed — lookup timed out");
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
    expect(() => parseSignals(raw)).toThrow("Could not read SignalPrism data");
  });
});

describe("negative EPS", () => {
  const [negative] = parseSignals(JSON.parse(readFileSync("tests/fixtures/signalprism-synthetic/negative-eps.json", "utf8"))).signals;

  it("says P/E is not meaningful and keeps the other parts", () => {
    expect(valuationText(negative.enrichment)).toBe("P/E n/m (negative EPS); price 2.2% below its 200-day average; P/B 2.3");
    expect(signalText(negative).split("\n")[1]).toBe("  P/E n/m (negative EPS); price 2.2% below its 200-day average; P/B 2.3");
  });

  it("also applies on zero EPS or on the reason alone", () => {
    const e = negative.enrichment!;
    expect(valuationText({ ...e, eps_ttm: "0", null_reasons: {} })).toContain("P/E n/m (negative EPS)");
    expect(valuationText({ ...e, eps_ttm: null, null_reasons: { pe_ttm: "eps_not_meaningful" } })).toContain("P/E n/m (negative EPS)");
  });

  it("adds nothing when P/E is missing for another reason", () => {
    const e = { ...negative.enrichment!, eps_ttm: "1.25", null_reasons: { pe_ttm: "backfill_no_price" } };
    expect(valuationText(e)).toBe("price 2.2% below its 200-day average; P/B 2.3");
  });

  it("does not replace a P/E that exists", () => {
    const e = { ...negative.enrichment!, eps_ttm: "1.25", pe_at_insider_price: "12", null_reasons: {} };
    expect(valuationText(e)).toBe("P/E 12.0 at filing; price 2.2% below its 200-day average; P/B 2.3");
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
    const s = withReasons({ eps_ttm: "no_sec_facts", pe_ttm: "no_sec_facts", close: "backfill_no_price" });
    expect(second(s)).toBe(
      "  Valuation: not computed — SEC has no financial data for this issuer (common for funds); no price lookup (filed outside the price window)",
    );
  });

  it("explains a foreign issuer", () => {
    expect(second(withReasons({ pe_ttm: "foreign_filer_unsupported" }))).toBe("  Valuation: not computed — reports under IFRS in a non-US currency");
  });

  it("explains a missing ticker", () => {
    expect(second(withReasons({ close: "no_ticker" }))).toBe("  Valuation: not computed — no ticker to price");
  });

  it("explains non-positive EPS when nothing else was computed", () => {
    expect(second(withReasons({ pe_ttm: "eps_not_meaningful" }))).toBe("  Valuation: not computed — negative or zero EPS (P/E n/m)");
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
    expect(second(full)).toBe("  P/E 14.0 (13.2 at filing); price 3.9% above its 200-day average; P/B 2.8");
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
    expect(clusterText(cluster as Parameters<typeof clusterText>[0])).toContain("officer A: $500");
  });

  it("prints a cluster member's own shares, and prefers them over the matching signal", () => {
    const member = { insider: "A", role: "CEO", value_usd: "500", txn_date: "2026-11-09", shares: "3500" };
    const cluster = { ticker: "FMN", company: "X", insider_count: 2, total_value_usd: "1000", window_start: "a", window_end: "b", held_via: null, members: [member] };
    const matching = { ...full, insiders: ["A"], txn_date: "2026-11-09", shares: "999" };
    const as = (c: unknown) => c as Parameters<typeof clusterText>[0];
    expect(clusterText(as(cluster))).toContain("CEO A: 3,500 shares, $500");
    expect(clusterText(as(cluster), [matching])).toContain("CEO A: 3,500 shares, $500");
    expect(clusterText(as({ ...cluster, members: [{ ...member, shares: undefined }] }), [matching])).toContain("CEO A: 999 shares, $500");
  });
});

describe("every SignalPrism reason code", () => {
  const expected: Record<string, string> = {
    backfill_no_price: "no price lookup (filed outside the price window)",
    no_sec_facts: "SEC has no financial data for this issuer (common for funds)",
    foreign_filer_unsupported: "reports under IFRS in a non-US currency",
    eps_not_meaningful: "negative or zero EPS (P/E n/m)",
    equity_not_meaningful: "negative equity (P/B n/m)",
    no_eps_facts: "no EPS reported to SEC",
    no_equity: "no equity figure reported to SEC",
    no_facts: "SEC financial data unavailable",
    facts_unavailable: "SEC financial data unavailable",
    insufficient_quarters: "not enough quarterly EPS data",
    fundamentals_stale: "latest SEC figures are too old",
    no_shares_outstanding: "no current share count",
    shares_outstanding_stale: "no current share count",
    no_price: "no price available",
    price_unavailable: "no price available",
    price_unconfigured: "no price provider configured",
    insufficient_history: "not enough price history",
    flat_range: "no 52-week range",
    no_ticker: "no ticker to price",
    timeout: "lookup timed out",
  };

  it("maps to its text and nothing else is mapped", () => {
    expect(REASON_TEXT).toEqual(expected);
  });

  it.each(Object.entries(expected))("%s shows in the valuation line", (code, text) => {
    expect(second(withReasons({ pe_ttm: code }))).toBe(`  Valuation: not computed — ${text}`);
  });
});

it("words eps_not_meaningful next to another reason", () => {
  expect(second(withReasons({ pe_ttm: "eps_not_meaningful", pb: "no_equity" }))).toBe(
    "  Valuation: not computed — negative or zero EPS (P/E n/m); no equity figure reported to SEC",
  );
});
