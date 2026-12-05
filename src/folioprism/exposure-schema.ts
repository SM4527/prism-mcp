import * as z from "zod";
import { PrismAppError } from "../http.js";

/** FolioPrism's /api/exposure (v1.5.0). Percentages only, as decimal strings. Not called yet. */

const Result = z.strictObject({
  ticker: z.string(),
  held: z.boolean(),
  totalPct: z.string(),
  directPct: z.string(),
  viaFunds: z.array(z.strictObject({ fund: z.string(), pct: z.string() })),
  inTop50: z.boolean(),
  rank: z.number().int().nullable(),
  mergedWith: z.array(z.string()),
});

const Exposure = z.strictObject({
  asOf: z.string(),
  priceTime: z.string().nullable(),
  coveragePct: z.string().nullable(),
  mergeShareClasses: z.boolean(),
  results: z.array(Result),
});

export type Exposure = z.infer<typeof Exposure>;
export type ExposureResult = Exposure["results"][number];

/** Validate an /api/exposure document. */
export function parseExposure(raw: unknown): Exposure {
  const result = Exposure.safeParse(raw);
  if (result.success) return result.data;
  const path = result.error.issues[0].path.join(".") || "(root)";
  throw new PrismAppError(`FolioPrism returned data in an unexpected shape at ${path}`);
}
