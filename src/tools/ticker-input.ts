import * as z from "zod";

/** The ticker input every single-ticker tool takes. Handlers upper-case it. */
export const TickerInput = z.string().min(1).describe("Stock ticker, any case.");
