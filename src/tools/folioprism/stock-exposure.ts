import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import * as z from "zod";
import type { Analysis } from "../../folioprism/schema.js";
import { normalizeTicker } from "../../folioprism/ticker.js";
import { registerTool, type ToolContext } from "../register.js";
import { toolResult } from "../result.js";
import { TickerInput } from "../ticker-input.js";
import { readLookup } from "./exposure-lookup.js";
import { amountText, DATA_NOTICE, DIRECT_HOLDING, exposureText, isFull, PctOutput, TOP_50_NOTE } from "./shared.js";
import { toRow } from "./top-stocks.js";

const Fund = z.object({ ticker: z.string(), name: z.string().optional(), portfolioPct: PctOutput, valueUsd: z.number().optional() });
const Output = {
  found: z.boolean(),
  ticker: z.string(),
  name: z.string().optional(),
  portfolioPct: PctOutput.optional(),
  valueUsd: z.number().optional(),
  viaFunds: z.array(Fund).optional(),
  rank: z.number().int().optional(),
  coveragePct: z.number().nullable().optional(),
};

/** A ticker outside the Top 50: ask /api/exposure, or keep the Top 50 answer on FolioPrism older than 1.5.0 and for held funds. */
async function beyondTop50(ctx: ToolContext, analysis: Analysis, ticker: string): Promise<CallToolResult> {
  const exposure = await ctx.folioprism.exposure(ticker);
  const heldFund = analysis.intersection.coverage.items.some((i) => normalizeTicker(i.ticker) === normalizeTicker(ticker));
  const lookup = exposure && readLookup(exposure, ticker);
  if (!lookup || (!lookup.held && heldFund)) {
    return toolResult(`${ticker} is outside the Top 50 stock intersection. ${TOP_50_NOTE}`, { found: false, ticker });
  }
  const data = { ticker: ticker.toUpperCase(), coveragePct: lookup.coveragePct };
  if (!lookup.held) return toolResult(`${lookup.label}: ${lookup.text}.`, { found: false, ...data });
  const text = `${lookup.label} is ${lookup.text}.\nThis total is complete and includes every fund.`;
  return toolResult(text, { found: true, ...data, portfolioPct: lookup.portfolioPct ?? undefined, rank: lookup.rank ?? undefined, viaFunds: lookup.viaFunds });
}

/** Register `folioprism_stock_exposure`. */
export function registerStockExposure(server: McpServer, ctx: ToolContext): void {
  registerTool(
    server,
    ctx,
    "folioprism",
    "folioprism_stock_exposure",
    {
      title: "FolioPrism stock exposure",
      description:
        "Only how much of one stock you own and which funds it comes from: total look-through percent of the portfolio, each fund's contribution, and its rank. Requires a ticker; returns found: false when the stock is not held. For the top-N list use folioprism_top_stocks; for insider buys, valuation and returns on a ticker use prism_ticker_overview. Stocks beyond the Top 50 need FolioPrism 1.5.0 or newer; older versions report them as outside the Top 50. " +
        DATA_NOTICE,
      inputSchema: { ticker: TickerInput },
      outputSchema: Output,
    },
    async ({ ticker }) => {
      const analysis = await ctx.folioprism.analysis(false);
      const row = analysis.intersection.rows.find((r) => normalizeTicker(r.ticker) === normalizeTicker(ticker));
      if (!row) return beyondTop50(ctx, analysis, ticker);
      const { funds: viaFunds, ...stock } = toRow(row, isFull(ctx));
      const via = viaFunds.map((f) => (f.name === DIRECT_HOLDING ? exposureText({ ...f, ticker: `${f.ticker} (held directly)` }) : exposureText(f))).join(", ");
      const text = `${row.ticker} (${row.name}) is ${amountText(stock)} of the portfolio: ${via}.\nThis total is complete and includes every fund.`;
      return toolResult(text, { found: true, ...stock, viaFunds });
    },
  );
}
