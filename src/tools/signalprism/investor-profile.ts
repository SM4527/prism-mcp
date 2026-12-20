import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { NotFoundError } from "../../http.js";
import { InvestorResponse, type InvestorsResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { periodStatusWords } from "./change-text.js";
import { F13_WEIGHT_NOTE, holdingText, issuerText, stakeLines, tradeText } from "./investor-text.js";
import { asOfLine, FILING_WORDS, F13_WORDS, listLines, plural, SIGNAL_NOTICE } from "./shared.js";

type Followed = InvestorsResponse["investors"][number];

const HOLDINGS_SHOWN = 10;
const STAKES_CAP = 200;
const TRADES_CAP = 100;

/** The investor a name points at: an exact slug or display name, else the one whose slug or name contains it. */
export function findInvestor(investors: Followed[], name: string): { match?: Followed; candidates: Followed[] } {
  const wanted = name.trim().toLowerCase();
  const exact = investors.find((i) => i.slug.toLowerCase() === wanted || i.displayName.toLowerCase() === wanted);
  if (exact) return { match: exact, candidates: [exact] };
  const partial = investors.filter((i) => i.slug.toLowerCase().includes(wanted) || i.displayName.toLowerCase().includes(wanted));
  return { match: partial.length === 1 ? partial[0] : undefined, candidates: partial };
}

export function choices(investors: Followed[]): string {
  return investors.map((i) => `${i.displayName} (${i.slug})`).join(", ");
}

const TICKER_SHAPE = /^[A-Za-z]{1,5}(\.[A-Za-z])?$/;

/** True when the name looks like a ticker that SignalPrism tracks. */
export async function isKnownTicker(ctx: ToolContext, name: string): Promise<boolean> {
  if (!TICKER_SHAPE.test(name)) return false;
  try {
    await ctx.signalprism.ticker(name.toUpperCase());
    return true;
  } catch (error) {
    if (error instanceof NotFoundError) return false;
    throw error;
  }
}

export function error(text: string) {
  return { isError: true, content: [{ type: "text" as const, text }] };
}

export function notFound(name: string, followed: Followed[], candidates: Followed[]) {
  const text =
    candidates.length > 1
      ? `"${name}" matches ${candidates.length} followed investors: ${choices(candidates)}. Ask again with one of these names.`
      : `SignalPrism does not follow an investor called "${name}". Followed investors: ${choices(followed)}.`;
  return error(text);
}

function f13Lines(f13: NonNullable<InvestorResponse["f13"]>, investor: string): string[] {
  const pending = f13.newHoldingsPending ? " A 13F amendment with new holdings is pending and not merged yet." : "";
  const head = `Latest 13F (${F13_WORDS}): period ${f13.period}, filed ${f13.filedAt}, ${plural(f13.holdingCount, "holding")}.${pending} Showing the top ${Math.min(HOLDINGS_SHOWN, f13.holdings.length)} of ${f13.holdingCount} by value. ${F13_WEIGHT_NOTE}`;
  return [head, ...f13.holdings.slice(0, HOLDINGS_SHOWN).map((h) => `  ${holdingText(h, investor)}`)];
}

/** Register `signalprism_investor_profile`. */
export function registerInvestorProfile(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_investor_profile",
    {
      title: "SignalPrism one followed investor",
      description:
        "Everything about one named big investor: stake filings by issuer (open stakes first, then exits), Form 4 trades, the latest 13F's top holdings as a share of that investor's portfolio, and excluded issuers. Use for \"what has Icahn filed lately?\" or \"what does Pershing hold?\". Only for a named investor or fund, never a stock ticker: for \"which big investors hold <TICKER>\" use signalprism_ticker; for \"which big investors are active?\" use signalprism_investor_activity; for changes since last quarter use signalprism_investor_changes. " +
        FILING_WORDS +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        investor: z.string().min(1).describe('Investor slug or display name, any case; a unique part works, e.g. "icahn" or "Pershing Square". If several match, the answer lists them.'),
      },
      outputSchema: InvestorResponse.shape,
    },
    async ({ investor }) => {
      const followed = (await ctx.signalprism.investors(1)).investors;
      const { match, candidates } = findInvestor(followed, investor);
      if (!match && candidates.length === 0 && (await isKnownTicker(ctx, investor.trim()))) {
        const symbol = investor.trim().toUpperCase();
        return error(`${symbol} looks like a stock ticker. Use signalprism_ticker with ticker ${symbol} to see which big investors hold it.`);
      }
      if (!match) return notFound(investor, followed, candidates);
      const r = await ctx.signalprism.investor(match.slug);
      const head = `${r.displayName}${r.style ? ` (${r.style})` : ""}: ${plural(r.stakes.length, "stake filing")}${r.stakes.length >= STAKES_CAP ? ` (SignalPrism sends at most ${STAKES_CAP})` : ""}, ${plural(r.trades.length, "Form 4 trade")}${r.trades.length >= TRADES_CAP ? ` (SignalPrism sends at most ${TRADES_CAP})` : ""}${r.enabled ? "" : ", currently switched off in SignalPrism"}.`;
      const excluded = r.excludedIssuers.map((e) => issuerText(e.issuer));
      const lines = [
        ...stakeLines(r.stakes),
        ...listLines(r.trades.map(tradeText), "trades"),
        ...(r.f13 ? f13Lines(r.f13, r.displayName) : ["No 13F on file."]),
        ...(r.f13Period ? [`13F changes status for ${r.f13Period.period}: ${periodStatusWords(r.f13Period)}. For the changes use signalprism_investor_changes.`] : []),
        ...(excluded.length > 0 ? [`Excluded issuers (no alerts or badge for this investor): ${excluded.join("; ")}.`] : []),
        ...(r.unresolvedExclusions.length > 0 ? [`Exclusions SignalPrism could not match to an issuer yet: ${r.unresolvedExclusions.join(", ")}.`] : []),
      ];
      return toolResult([asOfLine(r.asOf), head, ...lines].join("\n"), r);
    },
  );
}
