import * as z from "zod";
import type { TickerExposure } from "../../folioprism/client.js";
import { DIRECT_HOLDING, pct, pctText } from "./shared.js";

export const LookupFund = z.object({ ticker: z.string(), name: z.string().optional(), portfolioPct: z.number() });

export interface Lookup {
  /** The requested ticker, with FolioPrism's form when it differs. */
  label: string;
  held: boolean;
  /** Text after the ticker, such as "0.31% of the portfolio (rank 52), via VTI 0.19%". */
  text: string;
  portfolioPct: number | null;
  rank: number | null;
  viaFunds: z.infer<typeof LookupFund>[];
  heldDirect: boolean;
  coveragePct: number | null;
}

/** "0.31%", or "<0.01%" for a held amount that 2 decimals would show as zero. */
function smallPctText(value: number): string {
  return value > 0 && value < 0.01 ? "<0.01%" : pctText(value);
}

function notHeldText(coveragePct: number | null): string {
  if (coveragePct === null || coveragePct >= 100) return "Not held";
  return `Not found in your holdings (look-through coverage ${Math.floor(coveragePct)}%)`;
}

/** The ticker as asked, plus FolioPrism's form when it differs: "BRK-B (listed as BRK.B)". */
function labelFor(requested: string, listed: string): string {
  const asked = requested.toUpperCase();
  return asked === listed ? asked : `${asked} (listed as ${listed})`;
}

/** Read an /api/exposure answer for a stock outside the Top 50: its percent, rank and funds, or why it was not found. */
export function readLookup({ result, coveragePct }: TickerExposure, requested: string): Lookup {
  const label = labelFor(requested, result.ticker);
  const coverage = coveragePct === null ? null : pct(coveragePct);
  if (!result.held) {
    return { label, held: false, text: notHeldText(coverage), portfolioPct: null, rank: null, viaFunds: [], heldDirect: false, coveragePct: coverage };
  }
  const direct = pct(result.directPct);
  const funds: Lookup["viaFunds"] = result.viaFunds.map((f) => ({ ticker: f.fund, portfolioPct: pct(f.pct) }));
  const viaFunds: Lookup["viaFunds"] = direct > 0 ? [{ ticker: result.ticker, name: DIRECT_HOLDING, portfolioPct: direct }, ...funds] : funds;
  const via = viaFunds.map((f) => `${f.ticker}${f.name ? " (held directly)" : ""} ${smallPctText(f.portfolioPct)}`).join(", ");
  const total = pct(result.totalPct);
  const rank = result.rank === null ? "" : ` (rank ${result.rank})`;
  const text = `${smallPctText(total)} of the portfolio${rank}, via ${via}`;
  return { label, held: true, text, portfolioPct: total, rank: result.rank, viaFunds, heldDirect: direct > 0, coveragePct: coverage };
}
