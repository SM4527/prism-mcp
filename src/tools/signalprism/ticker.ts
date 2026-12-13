import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TickerResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { TickerInput } from "../ticker-input.js";
import { bigInvestorsLines } from "./investor-text.js";
import { asOfLine, clusterText, HOLDINGS_NOTICE, INVESTOR_LINE_NOTICE, listLines, ownSharesText, plural, RETURNS_NOTICE, SCORE_NOTICE, SIGNAL_NOTICE, signalText, VALUATION_NOTICE } from "./shared.js";

/** Register `signalprism_ticker`. */
export function registerTicker(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "signalprism",
    "signalprism_ticker",
    {
      title: "SignalPrism one ticker",
      description:
        "Only insider and big-investor history for one ticker: every insider buy in the last 12 months including plan buys (flagged by a plan badge), clusters, per-filing valuation and returns, and which followed investors hold it (also for a ticker not on the watch list, then with no insider signals). Use for \"every insider buy in X\" or \"which big investors hold X\". Use this instead of prism_ticker_overview when the user asks for every buy, plan buys, or the full history of one ticker. Funds and foreign issuers are accepted. " +
        HOLDINGS_NOTICE +
        " " +
        VALUATION_NOTICE +
        " " +
        RETURNS_NOTICE +
        " " +
        INVESTOR_LINE_NOTICE +
        " " +
        SCORE_NOTICE +
        " " +
        SIGNAL_NOTICE,
      inputSchema: { ticker: TickerInput },
      outputSchema: TickerResponse.shape,
    },
    async ({ ticker }) => {
      const r = await ctx.signalprism.ticker(ticker.toUpperCase());
      const held = r.held_via === null ? "not held" : `you hold it: ${r.held_via === "funds" ? "via funds" : "directly"}`;
      const head = r.tracked === false
        ? `${r.ticker} (${r.company ?? "unknown"}): Not on your SignalPrism watch list, so no insider signals.`
        : `${r.ticker} (${r.company ?? "unknown"}), ${ownSharesText(r.ticker)}, ${held}. ${plural(r.signals.length, "signal")} since ${r.since}, ${r.plan_count} of them plan buys, ${plural(r.clusters.length, "cluster")}.`;
      const lines = [
        ...listLines(r.signals.map((s) => signalText(s, true)), "signals"),
        ...listLines(r.clusters.map((c) => clusterText(c, r.signals)), "clusters"),
      ];
      return toolResult([asOfLine(r.as_of), head, ...lines, ...bigInvestorsLines(r.investors)].join("\n"), r);
    },
  );
}
