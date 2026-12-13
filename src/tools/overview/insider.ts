import * as z from "zod";
import { BigInvestor, ClusterItem, SignalItem, type TickerResponse } from "../../signalprism/schema.js";
import { bigInvestorsLines } from "../signalprism/investor-text.js";
import { asOfLine, clusterText, plural, signalText, valuationLine } from "../signalprism/shared.js";

/** Most signals listed in the overview. */
export const LATEST_SIGNALS = 5;

export const InsiderSection = z.object({
  as_of: z.string(),
  /** False for a ticker not on the watch list that a followed investor holds (SignalPrism 0.6.1+). */
  tracked: z.boolean().optional(),
  held_via: z.enum(["direct", "funds"]).nullable(),
  since: z.string(),
  signal_count: z.number().int(),
  round_trip_count: z.number().int(),
  plan_count: z.number().int(),
  latest_signals: z.array(SignalItem),
  clusters: z.array(ClusterItem),
  investors: z.array(BigInvestor).nullable(),
});
export type InsiderSection = z.infer<typeof InsiderSection>;

/** The valuation of the newest signal that has one; every value stays a decimal string. */
export const ValuationSection = z.object({
  signal_txn_date: z.string(),
  status: z.string(),
  pe_ttm: z.string().nullable(),
  pe_at_insider_price: z.string().nullable(),
  pct_vs_dma: z.string().nullable(),
  pb: z.string().nullable(),
});
export type ValuationSection = z.infer<typeof ValuationSection>;

const newestFirst = (a: { txn_date: string }, b: { txn_date: string }) => b.txn_date.localeCompare(a.txn_date);

/** The `insider` section: counts, the newest signals (valuation left to its own section) and clusters. */
export function insiderSection(r: TickerResponse): { data: InsiderSection; text: string[] } {
  const sorted = [...r.signals].sort(newestFirst);
  const latest = sorted.slice(0, LATEST_SIGNALS).map((s) => ({ ...s, enrichment: undefined }));
  const roundTrips = r.round_trip_count ?? r.signals.filter((s) => s.round_trip).length;
  const data = {
    as_of: r.as_of,
    ...(r.tracked !== undefined && { tracked: r.tracked }),
    held_via: r.held_via,
    since: r.since,
    signal_count: r.signals.length,
    round_trip_count: roundTrips,
    plan_count: r.plan_count,
    latest_signals: latest,
    clusters: r.clusters,
    investors: r.investors ?? null,
  };
  if (r.tracked === false) {
    const none = `Insiders (SignalPrism, ${asOfLine(r.as_of)}): not on your SignalPrism watch list, so no insider signals.`;
    return { data, text: [none, ...bigInvestorsLines(r.investors)] };
  }
  const head = `Insiders (SignalPrism, ${asOfLine(r.as_of)}): ${plural(r.signals.length, "signal")} since ${r.since}, ${plural(roundTrips, "round trip")} (not ${roundTrips === 1 ? "a buy" : "buys"}), ${plural(r.plan_count, "plan buy")}, ${plural(r.clusters.length, "cluster")}.`;
  const more = r.signals.length > latest.length ? [`Showing the latest ${latest.length} of ${r.signals.length}.`] : [];
  return { data, text: [head, ...latest.map((s) => signalText(s, true)), ...more, ...r.clusters.map((c) => clusterText(c, r.signals)), ...bigInvestorsLines(r.investors)] };
}

/** The `valuation` section and its text line, or null when no signal carries an enrichment. */
export function valuationSection(r: TickerResponse): { data: ValuationSection; text: string } | null {
  const signal = [...r.signals].sort(newestFirst).find((s) => s.enrichment);
  const e = signal?.enrichment;
  if (!signal || !e) return null;
  const data = {
    signal_txn_date: signal.txn_date,
    status: e.status,
    pe_ttm: e.pe_ttm ?? null,
    pe_at_insider_price: e.pe_at_insider_price ?? null,
    pct_vs_dma: e.pct_vs_dma ?? null,
    pb: e.pb ?? null,
  };
  return { data, text: `Valuation (signal of ${signal.txn_date}): ${valuationLine(signal)?.replace(/^Valuation: /, "")}` };
}
