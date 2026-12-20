import { Decimal } from "decimal.js";
import type { BigInvestor, Holding, Stake, Trade } from "../../signalprism/schema.js";
import { moveWords } from "./change-text.js";
import { dollars, EXCLUDED_TEXT, F13_WORDS, listLines, sharesText, stakeFormWords } from "./shared.js";

type Issuer = Stake["issuer"];

/** Only the on-your-list and held-via labels SignalPrism gives; never an amount of your holdings. */
function mineText(issuer: Issuer): string {
  if (issuer.heldVia) return `, you hold it ${issuer.heldVia === "funds" ? "via funds" : "directly"}`;
  return issuer.onWatchlist ? ", on your watch list" : "";
}

/** "Delta Fern Logistics Inc (DFLI), on your watch list". */
export function issuerText(issuer: Issuer, fallbackName?: string): string {
  const name = issuer.name ?? fallbackName ?? issuer.ticker ?? "unknown issuer";
  const label = issuer.ticker === null ? " (no ticker)" : issuer.ticker !== name ? ` (${issuer.ticker})` : "";
  return `${name}${label}${mineText(issuer)}`;
}

const excludedSuffix = (excluded: boolean) => (excluded ? ` [${EXCLUDED_TEXT}]` : "");

/** "older-format activist stake filing in Delta Fern Logistics Inc, details not parsed, filed 2026-08-13"; no issuer phrase when it is unknown. */
function legacyStakeText(s: Stake): string {
  const kind = s.formType.includes("13D") ? "activist " : s.formType.includes("13G") ? "passive " : "";
  const known = s.issuer.name ?? s.issuer.ticker;
  return `older-format ${kind}stake filing${known ? ` in ${issuerText(s.issuer)}` : ""}, details not parsed, filed ${s.filedAt}${excludedSuffix(s.excluded)}`;
}

/** A percent with its direction in words: "10% (down from 10.1%)", "40% (unchanged)", "7.27% (new stake)", "4.9% (exit filing; earlier stake not on file)". */
export function pctWords(pct: string, prev: string | null): string {
  if (prev === null) return `${pct}% (${Number(pct) < 5 ? "exit filing; earlier stake not on file" : "new stake"})`;
  const change = new Decimal(pct).comparedTo(prev);
  return `${pct}% (${change === 0 ? "unchanged" : `${change > 0 ? "up" : "down"} from ${prev}%`})`;
}

/** A stake filing: "activist stake filing (over 5%): 8.3% (up from 8%) in Delta Fern Logistics Inc, filed 2026-12-10". */
export function stakeText(s: Stake): string {
  if (s.isLegacy) return legacyStakeText(s);
  const belowFive = s.stakePct !== null && Number(s.stakePct) < 5 && s.open !== true;
  const below = belowFive && s.prevStakePct !== null ? ", now below 5%" : "";
  const size = s.stakePct === null ? "size not in the filing data" : `${pctWords(s.stakePct, s.prevStakePct)}${below}`;
  const form = belowFive ?stakeFormWords(s.formType).replace(" (over 5%)", "") : stakeFormWords(s.formType);
  return `${form}: ${size} in ${issuerText(s.issuer)}, filed ${s.filedAt}${excludedSuffix(s.excluded)}`;
}

const sized = (s: Stake) => s.stakePct !== null;
const key = (s: Stake) => s.issuer.cik ?? s.issuer.ticker ?? s.issuer.name ?? s.accession;

/** An earlier filing of the same issuer, short: "8.06% (down from 9.45%), filed 2026-11-20". */
function historyText(s: Stake): string {
  return s.stakePct === null ? `older-format filing, filed ${s.filedAt}` : `${pctWords(s.stakePct, s.prevStakePct)}, filed ${s.filedAt}`;
}

interface Entry {
  head: Stake;
  history: Stake[];
}

/**
 * One entry per issuer, newest first. An issuer is open when SignalPrism's issuer-level `open` says so, else when its
 * newest sized filing is 5% or more. An open entry is headed by its newest filing of 5% or more; other filings are history.
 */
function groupStakes(stakes: Stake[]): { open: Entry[]; exited: Entry[]; unsized: Entry[] } {
  const byIssuer = new Map<string, Stake[]>();
  for (const s of [...stakes].sort((x, y) => y.filedAt.localeCompare(x.filedAt))) byIssuer.set(key(s), [...(byIssuer.get(key(s)) ?? []), s]);
  const groups = { open: [] as Entry[], exited: [] as Entry[], unsized: [] as Entry[] };
  for (const rows of byIssuer.values()) {
    const newest = rows.find(sized);
    const flag = rows.find((r) => r.open !== undefined)?.open;
    const open = flag ?? (newest !== undefined && Number(newest.stakePct) >= 5);
    const head = (open ? rows.find((r) => sized(r) && Number(r.stakePct) >= 5) : newest) ?? newest ?? rows[0];
    const entry = { head, history: rows.filter((r) => r !== head) };
    groups[newest === undefined ? "unsized" : open ? "open" : "exited"].push(entry);
  }
  return groups;
}

function entryLines({ head, history }: Entry): string[] {
  return [`  ${stakeText(head)}`, ...(history.length > 0 ? [`    earlier filings: ${history.map(historyText).join("; ")}`] : [])];
}

/** Stake filings grouped by issuer: "Open stakes (5% or more)", "Exited (now below 5%)", then "Size not reported". */
export function stakeLines(stakes: Stake[]): string[] {
  const { open, exited, unsized } = groupStakes(stakes);
  const section = (title: string, entries: Entry[]) =>
    entries.length === 0 ? [] : [`${title}:`, ...listLines(entries.flatMap(entryLines), "stake lines")];
  return [...section("Open stakes (5% or more)", open), ...section("Exited (now below 5%)", exited), ...section("Size not reported", unsized)];
}

/** A Form 4 trade: "bought 600,000 shares of SIMPLEX HOLDINGS INC (SMPLX) at $5.00 ($3,000,000) on 2026-12-02". */
export function tradeText(t: Trade): string {
  const verb = t.side === "buy" ? "bought" : "sold";
  const plan = t.plan10b51 ? ", under a 10b5-1 plan" : "";
  return `${verb} ${sharesText(t.shares)} of ${issuerText(t.issuer)} at $${t.price} (${dollars(t.valueUsd)}) on ${t.txnDate ?? "an unknown date"}${plan}${excludedSuffix(t.excluded)}`;
}

/** A 13F holding: "BLUEFIELD ENERGY INC (BFLD): 150,000 shares, $3,000,000, 55.0% of Sample Activist LP's 13F portfolio". */
export function holdingText(h: Holding, investor: string): string {
  const pct = Number(h.pctOfPortfolio).toFixed(1);
  return `${issuerText(h.issuer, h.nameOfIssuer)}: ${sharesText(h.shares)}, ${dollars(h.valueUsd)}, ${pct}% of ${investor}'s 13F portfolio${excludedSuffix(h.excluded)}`;
}

export const F13_WEIGHT_NOTE = "13F weights are shares of the investor's portfolio, not ownership of the company.";

const RECENT_TRADES = 3;

function bigInvestorText(b: BigInvestor): string {
  const parts = [
    b.excluded ? EXCLUDED_TEXT : null,
    b.stake ? `${stakeFormWords(b.stake.formType)} ${pctWords(b.stake.stakePct, b.stake.prevStakePct)}, filed ${b.stake.filedAt}` : null,
    b.f13 ? `13F as of ${b.f13.period}: ${sharesText(b.f13.shares)}` : null,
    b.change ? `13F change: ${moveWords(b.change, b.change.previousPeriod, b.change.period)}` : null,
    ...b.trades.slice(0, RECENT_TRADES).map((t) => `Form 4: ${t.side === "buy" ? "bought" : "sold"} ${sharesText(t.shares)} on ${t.txnDate ?? "an unknown date"}${t.excluded ? ` [${EXCLUDED_TEXT}]` : ""}`),
    b.trades.length > RECENT_TRADES ? `${b.trades.length - RECENT_TRADES} more Form 4 trades in the structured result` : null,
  ].filter(Boolean);
  return `  ${b.displayName}: ${parts.join("; ")}`;
}

/** The "Big investors" block of a ticker: a head line and one short line per followed investor. Empty when there are none. */
export function bigInvestorsLines(investors: BigInvestor[] | null | undefined): string[] {
  if (!investors || investors.length === 0) return [];
  const head = `Big investors (followed investors with a stake, a 13F holding or Form 4 trades here; 13F = ${F13_WORDS}; past positions from public filings, not recommendations):`;
  return [head, ...investors.map(bigInvestorText)];
}
