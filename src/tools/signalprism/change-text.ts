import type { ChangeItem, F13Period } from "../../signalprism/schema.js";
import { EXCLUDED_TEXT, oneDecimal, plural, signedOneDecimal } from "./shared.js";

/** The fields of a change that the per-issuer view and the full item share. */
interface Move {
  kind: string;
  sharesChange: string | null;
  sharesChangePct: string | null;
  splitRatio?: string | null;
}

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** "1.2M shares", "80K shares" from a signed decimal string. */
function compactShares(value: string): string {
  const n = Math.abs(Number(value));
  return `${COMPACT.format(n)} share${n === 1 ? "" : "s"}`;
}

/** The "Q3 2026" of a quarter end such as "2026-09-30". */
export function quarterLabel(period: string): string {
  return `Q${Math.ceil(Number(period.slice(5, 7)) / 3)} ${period.slice(0, 4)}`;
}

/** What happened to one position (`splitRatio` is SignalPrism's own words, such as "10-for-1"), in words: "added 80K shares (+114.3%) between 2026-06-30 and 2026-09-30". */
export function moveWords(m: Move, previousPeriod: string | null, period: string): string {
  const split = m.splitRatio ? `split-adjusted ${m.splitRatio}, ` : "";
  const between = previousPeriod ? `between ${previousPeriod} and ${period}` : `in the ${period} 13F`;
  const size = m.sharesChange === null ? "" : `${compactShares(m.sharesChange)}${m.sharesChangePct === null ? "" : ` (${signedOneDecimal(m.sharesChangePct)}%)`} `;
  switch (m.kind) {
    case "added":
    case "trimmed":
      return `${split}${m.kind} ${size}${between}`;
    case "new":
      return `${split}new position${size ? `, ${size}` : " "}in the ${period} 13F`;
    case "exited":
      return `${split}exited ${between}`;
    case "unchanged":
      return m.splitRatio ? `${split}unchanged` : `unchanged ${between}`;
    case "not_reported":
      return "not reported yet: 13F missing, not an exit";
    default:
      return `${m.kind} ${between}`;
  }
}

const weight = (value: string | null) => (value === null ? null : `${oneDecimal(value)}%`);

/** The weight in the investor's 13F portfolio: ", now 4.4% of X's 13F portfolio (was 5.8%)". */
function weightWords(i: ChangeItem, investor: string): string {
  const [prev, now] = [weight(i.pctOfPortfolioPrev), weight(i.pctOfPortfolioNow)];
  const of = `of ${investor}'s 13F portfolio`;
  if (i.kind === "exited") return prev ? ` (was ${prev} ${of})` : "";
  if (now && prev) return `, now ${now} ${of} (was ${prev})`;
  return now ? `, now ${now} ${of}` : "";
}

/** One change as a line: "BLUEFIELD ENERGY INC (BFLD): added 80K shares (+114.3%) between ... , now 44.4% of X's 13F portfolio (was 57.9%)". */
export function changeLine(i: ChangeItem, investor: string, previousPeriod: string | null, period: string, view: { showExcluded: boolean; final: boolean }): string {
  const label = `${i.name} (${i.ticker ?? "no ticker"})`;
  const cusipNote = i.note !== null && i.note !== undefined && /cusip changed/i.test(i.note);
  const cusip = i.previousCusip || cusipNote ? ", CUSIP changed, same company" : "";
  const dropped = cusipNote || (!view.final && /previous period incomplete/i.test(i.note ?? ""));
  const note = i.note && !dropped ? ` [${i.note}]` : "";
  const excluded = view.showExcluded && i.excluded ? ` [${EXCLUDED_TEXT}]` : "";
  return `${label}: ${moveWords(i, previousPeriod, period)}${weightWords(i, investor)}${cusip}${note}${excluded}`;
}

/** The state of one quarter's 13F reports as words, with the missing filers named. */
export function periodStatusWords(p: F13Period): string {
  const counted = p.filers.filter((f) => !["retired", "ignored"].includes(f.state));
  const missing = counted.filter((f) => f.state === "missing").map((f) => f.label ?? f.cik);
  switch (p.status) {
    case "complete":
      return "complete";
    case "waiting":
      return `partly filed (${counted.filter((f) => f.state === "filed").length} of ${plural(counted.length, "filer")})${p.deadline ? `, due ${p.deadline}` : ""}`;
    case "filer_missing":
      return `13F missing from ${missing.join(", ") || "a filer"}: positions not reported yet, not exits`;
    case "no_previous":
      return "no earlier 13F on file";
    default:
      return p.status;
  }
}

/** Starts the header of an investor whose previous quarter is incomplete, so its changes may be wrong. */
export const PROVISIONAL_PREFIX = "Provisional (previous quarter incomplete): ";

/**
 * The status of an investor in the all-investors view, whose status can also be "not_on_file". The filers are used
 * when the row carries them; without them the wording is the plain status.
 */
export function investorStatusWords(status: string, period: string | null, extra: { filers?: F13Period["filers"] } = {}): string {
  const when = period ?? "this quarter";
  if (status === "not_on_file") return `no 13F on file for ${when}`;
  if (status === "waiting") return `13F not filed yet for ${when}`;
  const words = status === "filer_missing" && !extra.filers?.some((f) => f.state === "missing")
    ? "13F missing from a filer: positions not reported yet, not exits"
    : periodStatusWords({ period: when, previousPeriod: null, status, deadline: null, filers: extra.filers ?? [] });
  return words;
}

/** Counts for the activity line, zero kinds left out: "5 new positions, 1 added to, 1 exited". */
export function activityCountsWords(counts: Record<"new" | "added" | "trimmed" | "exited" | "notReported", number>): string {
  const parts = [
    counts.new && `${counts.new} new position${counts.new === 1 ? "" : "s"}`,
    counts.added && `${counts.added} added to`,
    counts.trimmed && `${counts.trimmed} trimmed`,
    counts.exited && `${counts.exited} exited`,
    counts.notReported && `${counts.notReported} not reported yet`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "no changes";
}

/** Counts in words, zero kinds left out: "2 new, 1 exited". */
export function countsWords(counts: Record<"new" | "added" | "trimmed" | "exited" | "notReported", number>): string {
  const parts = [
    counts.new && `${counts.new} new`,
    counts.added && `${counts.added} added`,
    counts.trimmed && `${counts.trimmed} trimmed`,
    counts.exited && `${counts.exited} exited`,
    counts.notReported && `${counts.notReported} not reported yet`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "no changes";
}
