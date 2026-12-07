import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TickerResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { TickerInput } from "../ticker-input.js";
import { asOfLine, clusterText, HOLDINGS_NOTICE, listLines, ownSharesText, plural, RETURNS_NOTICE, SCORE_NOTICE, SIGNAL_NOTICE, signalText, VALUATION_NOTICE } from "./shared.js";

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
        "One ticker: the tool for \"valuation for <TICKER>\" and for insider buys and clusters of a named stock, including funds and foreign issuers. Covers the last 12 months, including plan buys flagged by a plan badge, and its clusters. For any single-ticker question, use prism_ticker_overview first. " +
        HOLDINGS_NOTICE +
        " " +
        VALUATION_NOTICE +
        " " +
        RETURNS_NOTICE +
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
      const head = `${r.ticker} (${r.company ?? "unknown"}), ${ownSharesText(r.ticker)}, ${held}. ${plural(r.signals.length, "signal")} since ${r.since}, ${r.plan_count} of them plan buys, ${plural(r.clusters.length, "cluster")}.`;
      const lines = [
        ...listLines(r.signals.map((s) => signalText(s, true)), "signals"),
        ...listLines(r.clusters.map((c) => clusterText(c, r.signals)), "clusters"),
      ];
      return toolResult([asOfLine(r.as_of), head, ...lines].join("\n"), r);
    },
  );
}
