import * as z from "zod";
import type { TickerExposure } from "../../folioprism/client.js";
import type { Analysis } from "../../folioprism/schema.js";
import { normalizeTicker } from "../../folioprism/ticker.js";
import { readLookup } from "../folioprism/exposure-lookup.js";
import { amountText, DIRECT_HOLDING, exposureText, PctOutput, TOP_50_NOTE } from "../folioprism/shared.js";
import { toRow } from "../folioprism/top-stocks.js";

const Fund = z.object({ ticker: z.string(), name: z.string().optional(), portfolioPct: PctOutput, valueUsd: z.number().optional() });

/** The `portfolio` section. Dollar fields appear only when the config detail is full. */
export const PortfolioSection = z.object({
  in_top_50: z.boolean(),
  held_direct: z.boolean(),
  held_via_funds: z.array(Fund),
  exposure_pct: PctOutput.nullable(),
  value_usd: z.number().optional(),
  rank: z.number().int().optional(),
  coverage_pct: z.number().nullable().optional(),
});
export type PortfolioSection = z.infer<typeof PortfolioSection>;

/**
 * The ticker's exposure from the Top 50 intersection; beyond it, from `/api/exposure` when FolioPrism
 * answered (null on older FolioPrism), else its holding from the coverage list.
 */
export function portfolioSection(
  analysis: Analysis,
  symbol: string,
  full: boolean,
  exposure: TickerExposure | null,
): { data: PortfolioSection; text: string } {
  const wanted = normalizeTicker(symbol);
  const row = analysis.intersection.rows.find((r) => normalizeTicker(r.ticker) === wanted);
  if (row) {
    const { funds, ...stock } = toRow(row, full);
    const direct = funds.find((f) => f.name === DIRECT_HOLDING);
    const viaFunds = funds.filter((f) => f.name !== DIRECT_HOLDING);
    const parts = [
      direct && `${amountText(direct)} held directly`,
      viaFunds.length > 0 && `through funds: ${viaFunds.map(exposureText).join(", ")}`,
    ].filter(Boolean);
    const data = {
      in_top_50: true,
      held_direct: direct !== undefined,
      held_via_funds: viaFunds,
      exposure_pct: stock.portfolioPct,
      ...(full && { value_usd: stock.valueUsd }),
    };
    return { data, text: `Portfolio: ${symbol} is ${amountText(stock)} of the portfolio (${parts.join("; ")}).` };
  }
  const item = analysis.intersection.coverage.items.find((i) => normalizeTicker(i.ticker) === wanted);
  const lookup = exposure && readLookup(exposure, symbol);
  if (lookup && (lookup.held || !item)) {
    const data = {
      in_top_50: false,
      held_direct: lookup.heldDirect,
      held_via_funds: lookup.viaFunds.filter((f) => f.name === undefined),
      exposure_pct: lookup.portfolioPct,
      ...(lookup.rank !== null && { rank: lookup.rank }),
      coverage_pct: lookup.coveragePct,
    };
    return { data, text: `Portfolio: ${lookup.held ? `${lookup.label} is ` : ""}${lookup.text}.` };
  }
  const data = { in_top_50: false, held_direct: item !== undefined, held_via_funds: [], exposure_pct: null };
  const text = item
    ? `Portfolio: ${symbol} is ${item.source === "direct" ? "a stock" : "a fund"} you hold directly, outside the Top 50 look-through, so its percent is not shown.`
    : `Portfolio: ${symbol} is not in the Top 50 look-through and is not a holding. ${TOP_50_NOTE}`;
  return { data, text };
}
