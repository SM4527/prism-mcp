import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { InvestorsResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { stakeText, tradeText } from "./investor-text.js";
import { asOfLine, FILING_WORDS, listLines, plural, SIGNAL_NOTICE } from "./shared.js";

type Investor = InvestorsResponse["investors"][number];

const EVENTS_SHOWN = 3;

function investorLines(i: Investor, days: number): string[] {
  const f13 = i.latest13f ? `latest 13F period ${i.latest13f.period} (filed ${i.latest13f.filedAt})` : "no 13F on file";
  const { stakes, trades } = i.recent;
  const head = `${i.displayName}${i.style ? ` (${i.style})` : ""}: last activity ${i.lastActivity ?? "none"}; ${plural(i.openStakes, "open stake")}; ${f13}; in the last ${plural(days, "day")}: ${plural(stakes.length, "stake filing")}, ${plural(trades.length, "Form 4 trade")}.`;
  return [head, ...stakes.slice(0, EVENTS_SHOWN).map((s) => `  ${stakeText(s)}`), ...trades.slice(0, EVENTS_SHOWN).map((t) => `  ${tradeText(t)}`)];
}

/** Register `signalprism_investors`. */
export function registerInvestors(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_investors",
    {
      title: "SignalPrism followed investors",
      description:
        'The big investors SignalPrism follows and what they filed lately: last activity, open stakes, latest 13F period and recent events. Use it for "which big investors are active?". For one named investor (Icahn, Pershing Square) use signalprism_investor; for one ticker use signalprism_ticker. ' +
        FILING_WORDS +
        " " +
        SIGNAL_NOTICE,
      inputSchema: {
        days: z.number().int().min(1).max(400).optional().describe("Look-back window in days for recent events, 1 to 400, e.g. 30. Default 30."),
      },
      outputSchema: InvestorsResponse.shape,
    },
    async ({ days }) => {
      const r = await ctx.signalprism.investors(days);
      const head = `${plural(r.investors.length, "followed investor")}, filings from the last ${plural(r.days, "day")}.`;
      const rows = listLines(r.investors.flatMap((i) => investorLines(i, r.days)), "lines");
      return toolResult([asOfLine(r.asOf), head, ...rows].join("\n"), r);
    },
  );
}
