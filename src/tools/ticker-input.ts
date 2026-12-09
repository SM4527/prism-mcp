import * as z from "zod";

/** The ticker input every single-ticker tool takes. Handlers upper-case it. */
export const TickerInput = z.string().min(1).describe(
  'Stock ticker symbol, e.g. "NVDA" or "TSM" (US-listed ticker or ADR). Case-insensitive. One ticker per call.',
);
