import type { BigInvestor, Holding, Stake, Trade } from "../../signalprism/schema.js";
import { dollars, EXCLUDED_TEXT, F13_WORDS, sharesText, stakeFormWords } from "./shared.js";

type Issuer = Stake["issuer"];

/** Only the on-your-list and held-via labels SignalPrism gives; never an amount of your holdings. */
function mineText(issuer: Issuer): string {
  if (issuer.heldVia) return `, you hold it ${issuer.heldVia === "funds" ? "via funds" : "directly"}`;
  return issuer.onWatchlist ? ", on your watch list" : "";
}

/** "Delta Fern Logistics Inc (DFLI), on your watch list". */
export function issuerText(issuer: Issuer, fallbackName?: string): string {
  const name = issuer.name ?? fallbackName ?? issuer.ticker ?? "unknown issuer";
  return `${name}${issuer.ticker && issuer.ticker !== name ? ` (${issuer.ticker})` : ""}${mineText(issuer)}`;
}

const excludedSuffix = (excluded: boolean) => (excluded ? ` [${EXCLUDED_TEXT}]` : "");

/** "older-format activist stake filing in Delta Fern Logistics Inc, details not parsed, filed 2026-08-13"; no issuer phrase when it is unknown. */
function legacyStakeText(s: Stake): string {
  const kind = s.formType.includes("13D") ? "activist " : s.formType.includes("13G") ? "passive " : "";
  const known = s.issuer.name ?? s.issuer.ticker;
  return `older-format ${kind}stake filing${known ? ` in ${issuerText(s.issuer)}` : ""}, details not parsed, filed ${s.filedAt}${excludedSuffix(s.excluded)}`;
}

/** A stake filing: "activist stake filing (over 5%): 8.3% (was 8%) in Delta Fern Logistics Inc, filed 2026-12-10". */
export function stakeText(s: Stake): string {
  if (s.isLegacy) return legacyStakeText(s);
  const below = s.stakePct !== null && Number(s.stakePct) < 5 ? ", now below 5%" : "";
  const size = s.stakePct === null ? "size not in the filing data" : `${s.stakePct}%${s.prevStakePct ? ` (was ${s.prevStakePct}%)` : ""}${below}`;
  return `${stakeFormWords(s.formType)}: ${size} in ${issuerText(s.issuer)}, filed ${s.filedAt}${excludedSuffix(s.excluded)}`;
}

/** A Form 4 trade: "bought 600,000 shares of SIMPLEX HOLDINGS INC (SMPLX) at $5.00 ($3,000,000) on 2026-12-02". */
export function tradeText(t: Trade): string {
  const verb = t.side === "buy" ? "bought" : "sold";
  const plan = t.plan10b51 ? ", under a 10b5-1 plan" : "";
  return `${verb} ${sharesText(t.shares)} of ${issuerText(t.issuer)} at $${t.price} (${dollars(t.valueUsd)}) on ${t.txnDate ?? "an unknown date"}${plan}${excludedSuffix(t.excluded)}`;
}

/** A 13F holding: "BLUEFIELD ENERGY INC (BFLD): 150,000 shares, $3,000,000, 55.0% of their reported portfolio". */
export function holdingText(h: Holding): string {
  const pct = Number(h.pctOfPortfolio).toFixed(1);
  return `${issuerText(h.issuer, h.nameOfIssuer)}: ${sharesText(h.shares)}, ${dollars(h.valueUsd)}, ${pct}% of their reported portfolio${excludedSuffix(h.excluded)}`;
}

const RECENT_TRADES = 3;

function bigInvestorText(b: BigInvestor): string {
  const parts = [
    b.excluded ? `${EXCLUDED_TEXT} (shown, never alerted)` : null,
    b.stake ? `${stakeFormWords(b.stake.formType)} ${b.stake.stakePct}%${b.stake.prevStakePct ? ` (was ${b.stake.prevStakePct}%)` : ""}, filed ${b.stake.filedAt}` : null,
    b.f13 ? `13F as of ${b.f13.period}: ${sharesText(b.f13.shares)}` : null,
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
