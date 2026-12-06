import * as z from "zod";
import { FormatMismatchError } from "../http.js";

/**
 * Response contract of SignalPrism's /api/mcp/*, mirrored from SignalPrism. Money is US dollars
 * and percentages are percent, both as decimal strings; dates are Eastern Time. Roles are plain
 * strings so a role added in SignalPrism never breaks parsing.
 */

/** Roles SignalPrism filters on; used for the `role` tool input only. */
export const ROLES = ["CEO", "CFO", "COO", "PRESIDENT", "OTHER_OFFICER", "DIRECTOR", "HOLDER_10PCT", "OTHER"] as const;

const heldVia = z.enum(["direct", "funds"]).nullable();

const decimal = z.string().nullable().optional();
const text = z.string().nullable().optional();
const flag = z.boolean().nullable().optional();

/**
 * Valuation snapshot added in SignalPrism 0.3.0. Values are decimal strings, kept as strings. A value
 * SignalPrism could not compute is null with the reason in `null_reasons`. Without a price (signal filed
 * outside the price window) the price half and `pe_ttm`/`pb` are null. Open-ended fields are plain strings
 * and everything but `status` may be null (a fund has no fundamentals, a missing price has no source).
 * Loose, so a future field never breaks parsing.
 */
export const Enrichment = z.looseObject({
  status: z.string(),
  as_of: text,
  close: decimal,
  close_date: text,
  dma200: decimal,
  pct_vs_dma: decimal,
  high_52w: decimal,
  low_52w: decimal,
  pos_52w: decimal,
  eps_ttm: decimal,
  eps_basis: text,
  eps_q4_derived: flag,
  pe_ttm: decimal,
  pe_at_insider_price: decimal,
  bvps: decimal,
  pb: decimal,
  equity_includes_nci: flag,
  fundamentals_period_end: text,
  price_source: text,
  null_reasons: z.record(z.string(), z.string().nullable()).nullable().optional(),
});

/**
 * Past price returns after a filing, added in SignalPrism 0.5.0. Percentages are decimal strings. Basis,
 * benchmark and reason are plain strings so a later change in SignalPrism never breaks parsing. `baseDate` and
 * `targetDate` are null until the first close after the filing exists.
 */
export const ReturnsHorizon = z.strictObject({
  days: z.number().int(),
  status: z.enum(["pending", "ok", "unavailable"]),
  reason: z.string().nullable(),
  targetDate: z.string().nullable(),
  priceDate: z.string().nullable(),
  returnPct: z.string().nullable(),
  benchmarkReturnPct: z.string().nullable(),
  excessPp: z.string().nullable(),
});

export const Returns = z.strictObject({
  basis: z.string(),
  benchmark: z.string(),
  baseDate: z.string().nullable(),
  horizons: z.array(ReturnsHorizon),
});

export const SignalItem = z.strictObject({
  ticker: z.string().nullable(),
  company: z.string().nullable(),
  insiders: z.array(z.string()),
  role: z.string(),
  title_raw: z.string().nullable(),
  shares: z.string(),
  value_usd: z.string(),
  avg_price: z.string(),
  pct_increase: z.string().nullable(),
  new_position: z.boolean(),
  txn_date: z.string(),
  filed_at: z.string(),
  form_type: z.string(),
  score: z.number().int(),
  score_parts: z.array(z.strictObject({ label: z.string(), points: z.number().int() })),
  badges: z.array(z.string()),
  /** Added in SignalPrism 0.3.2: bought and sold the same shares the same day; not a real buy. */
  round_trip: flag,
  sold_same_day_shares: decimal,
  rule_match: z.boolean(),
  held_via: heldVia,
  sec_url: z.string(),
  /** Absent before SignalPrism 0.3.0; null when SignalPrism has no valuation for the signal. */
  enrichment: Enrichment.nullable().optional(),
  /** Added in SignalPrism 0.5.0; null when the signal is not eligible. Accepted, not shown yet. */
  returns: Returns.nullable().optional(),
});

export const SignalsResponse = z.strictObject({
  as_of: z.string(),
  filters: z.strictObject({
    days: z.number().int(),
    min_score: z.number().int(),
    role: z.string().nullable(),
    held_only: z.boolean(),
    watched_only: z.boolean(),
    include_plan: z.boolean(),
    /** Added in SignalPrism 0.3.2; optional so an older SignalPrism still parses. */
    include_round_trips: z.boolean().optional(),
  }),
  count: z.number().int(),
  truncated: z.boolean(),
  signals: z.array(SignalItem),
});

export const ClusterItem = z.strictObject({
  ticker: z.string().nullable(),
  company: z.string().nullable(),
  window_start: z.string(),
  window_end: z.string(),
  insider_count: z.number().int(),
  total_value_usd: z.string(),
  held_via: heldVia,
  members: z.array(
    z.strictObject({
      insider: z.string(),
      role: z.string(),
      value_usd: z.string(),
      txn_date: z.string(),
      /** Added in SignalPrism 0.3.3; absent before. */
      shares: z.string().optional(),
    }),
  ),
});

export const ClustersResponse = z.strictObject({
  as_of: z.string(),
  filters: z.strictObject({ days: z.number().int() }),
  clusters: z.array(ClusterItem),
});

export const TickerResponse = z.strictObject({
  as_of: z.string(),
  ticker: z.string(),
  company: z.string().nullable(),
  held_via: heldVia,
  since: z.string(),
  plan_count: z.number().int(),
  /** Added in SignalPrism 0.3.2; optional so an older SignalPrism still parses. */
  round_trip_count: z.number().int().optional(),
  signals: z.array(SignalItem),
  clusters: z.array(ClusterItem),
});

export const StatusResponse = z.strictObject({
  as_of: z.string(),
  stack: z.enum(["sample", "personal", "demo"]),
  companies_watched: z.number().int(),
  last_poll: z
    .strictObject({
      started_at: z.string(),
      finished_at: z.string().nullable(),
      new_filings: z.number().int(),
      new_signals: z.number().int(),
      errors: z.number().int(),
    })
    .nullable(),
  paused_until: z.string().nullable(),
  parse_errors: z.number().int(),
  /** Added in SignalPrism after 0.2.0; optional so an older SignalPrism still parses. */
  last_success_at: z.string().nullable().optional(),
  /** Added in SignalPrism 0.4.0; accepted, not shown yet. */
  folioprismExposure: z.enum(["available", "unavailable", "not_configured"]).optional(),
  /** Added in SignalPrism 0.5.0; accepted, not shown yet. */
  returns: z
    .strictObject({
      lastFillAt: z.string().nullable(),
      ok30: z.number().int(),
      ok90: z.number().int(),
      pending: z.number().int(),
      unavailable: z.number().int(),
    })
    .optional(),
});

const isoTime = z.iso.datetime({ offset: true });

/**
 * Output of `signalprism_status`, stable for callers such as PrismBrief. Times are ISO 8601 with an
 * offset. When SignalPrism isn't reachable, everything but `reachable`, `lastError` and `checkedAt` is null.
 */
export const SignalPrismStatusShape = {
  reachable: z.boolean(),
  stack: z.enum(["sample", "personal", "demo"]).nullable(),
  lastPollAt: isoTime.nullable(),
  lastSuccessfulPollAt: isoTime.nullable(),
  parseErrorsTotal: z.number().int().nullable(),
  companiesWatched: z.number().int().nullable(),
  backoffUntil: isoTime.nullable(),
  lastError: z.string().nullable(),
  checkedAt: isoTime,
};
export const SignalPrismStatusOutput = z.strictObject(SignalPrismStatusShape);
export type SignalPrismStatusOutput = z.infer<typeof SignalPrismStatusOutput>;

export type SignalItem = z.infer<typeof SignalItem>;
export type SignalsResponse = z.infer<typeof SignalsResponse>;
export type ClusterItem = z.infer<typeof ClusterItem>;
export type ClustersResponse = z.infer<typeof ClustersResponse>;
export type TickerResponse = z.infer<typeof TickerResponse>;
export type StatusResponse = z.infer<typeof StatusResponse>;

function parser<T>(schema: z.ZodType<T>): (raw: unknown) => T {
  return (raw) => {
    const result = schema.safeParse(raw);
    if (result.success) return result.data;
    const path = result.error.issues[0].path.join(".") || "(root)";
    console.error(`SignalPrism: unexpected shape at ${path}`);
    throw new FormatMismatchError("Could not read SignalPrism data (format mismatch; prism-mcp may need an update)");
  };
}

/**
 * Set a signal's enrichment to null when it does not parse, so one odd valuation never fails the call.
 * Logs the failing path only, never a value.
 */
function dropBadEnrichment(raw: unknown, where: string): unknown {
  const signals = (raw as { signals?: { enrichment?: unknown }[] } | null)?.signals;
  if (!Array.isArray(signals)) return raw;
  signals.forEach((signal, i) => {
    const result = Enrichment.nullable().optional().safeParse(signal?.enrichment);
    if (result.success) return;
    const path = ["signals", i, "enrichment", ...result.error.issues[0].path].join(".");
    console.error(`SignalPrism ${where}: enrichment set to null, unexpected shape at ${path}`);
    signal.enrichment = null;
  });
  return raw;
}

const parseSignalsStrict = parser(SignalsResponse);
const parseTickerStrict = parser(TickerResponse);

export const parseSignals = (raw: unknown) => parseSignalsStrict(dropBadEnrichment(raw, "signals"));
export const parseClusters = parser(ClustersResponse);
export const parseTicker = (raw: unknown) => parseTickerStrict(dropBadEnrichment(raw, "ticker"));
export const parseStatus = parser(StatusResponse);
