import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { TickerResponse } from "../../signalprism/schema.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { asOfLine, clusterText, HOLDINGS_NOTICE, listLines, ownSharesText, SIGNAL_NOTICE, signalText, VALUATION_NOTICE } from "./shared.js";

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
        "One ticker: the tool for \"valuation for <TICKER>\" and for insider buys and clusters of a named stock, including funds and foreign issuers. Covers the last 12 months, including plan buys flagged by a plan badge, and its clusters. " +
        HOLDINGS_NOTICE +
        " " +
        VALUATION_NOTICE +
        " " +
        SIGNAL_NOTICE,
      inputSchema: { ticker: z.string().min(1).describe("Stock ticker, any case.") },
      outputSchema: TickerResponse.shape,
    },
    async ({ ticker }) => {
      const r = await ctx.signalprism.ticker(ticker.toUpperCase());
      const held = r.held_via === null ? "not held" : `you hold it: ${r.held_via === "funds" ? "via funds" : "directly"}`;
      const head = `${r.ticker} (${r.company ?? "unknown"}), ${ownSharesText(r.ticker)}, ${held}. ${r.signals.length} signals since ${r.since}, ${r.plan_count} of them plan buys, ${r.clusters.length} clusters.`;
      const lines = [
        ...listLines(r.signals.map(signalText), "signals"),
        ...listLines(r.clusters.map(clusterText), "clusters"),
      ];
      return toolResult([asOfLine(r.as_of), head, ...lines].join("\n"), r);
    },
  );
}
