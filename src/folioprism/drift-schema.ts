import * as z from "zod";
import { PrismAppError } from "../http.js";

/** FolioPrism's /api/drift (v1.4.0). Numbers are decimal strings; percentages only. */

const Subject = z.object({ ticker: z.string(), pct: z.string(), overCap: z.boolean() });

const Rule = z.object({
  id: z.number(),
  type: z.enum(["asset_class", "sector", "top10", "single_stock"]),
  label: z.string(),
  status: z.enum(["ok", "breached", "unknown"]),
  reason: z.enum(["stale_prices", "low_coverage", "no_data"]).nullable(),
  base: z.enum(["portfolio", "equity"]),
  target: z.string(),
  actual: z.string(),
  lower: z.string().nullable(),
  upper: z.string(),
  recoveryMargin: z.string(),
  marginClamped: z.boolean(),
  recovering: z.boolean(),
  subjects: z.array(Subject),
});

const Drift = z.object({
  asOf: z.string(),
  priceTime: z.string().nullable(),
  coveragePct: z.string().nullable(),
  bandMode: z.enum(["absolute", "relative"]),
  rules: z.array(Rule),
});

export type Drift = z.infer<typeof Drift>;
export type DriftRule = Drift["rules"][number];

/** Validate an /api/drift document. */
export function parseDrift(raw: unknown): Drift {
  const result = Drift.safeParse(raw);
  if (result.success) return result.data;
  const path = result.error.issues[0].path.join(".") || "(root)";
  throw new PrismAppError(`FolioPrism returned data in an unexpected shape at ${path}`);
}
