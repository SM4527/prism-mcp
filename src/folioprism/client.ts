import { getJson, NotFoundError, PrismAppError } from "../http.js";
import { type Drift, parseDrift } from "./drift-schema.js";
import { type ExposureResult, parseExposure } from "./exposure-schema.js";
import { type Analysis, parseAnalysis } from "./schema.js";
import { normalizeTicker } from "./ticker.js";

const APP = "FolioPrism";
export const ANALYSIS_TIMEOUT_MS = 30_000;

export interface ClientOptions {
  ttlMs?: number;
  timeoutMs?: number;
  now?: () => number;
}

export interface TickerExposure {
  result: ExposureResult;
  /** Equity look-through coverage, 0-100 as a decimal string; null when no stocks are held. */
  coveragePct: string | null;
}

export interface FolioPrismClient {
  analysis(mergeShareClasses: boolean): Promise<Analysis>;
  /** Never cached: each call updates FolioPrism's stored drift status. */
  drift(): Promise<Drift>;
  /** One ticker's look-through exposure with the portfolio's coverage, or null when FolioPrism is older than 1.5.0 (404). */
  exposure(ticker: string): Promise<TickerExposure | null>;
}

const DRIFT_NEEDS_NEWER = "folioprism_drift needs FolioPrism 1.4.0 or newer";
const EXPOSURE_NEEDS_NEWER = "FolioPrism is older than 1.5.0";

/** A GET-only FolioPrism client that caches each analysis URL for `ttlMs`. */
export function createFolioPrismClient(
  baseUrl: string,
  { ttlMs = 60_000, timeoutMs = ANALYSIS_TIMEOUT_MS, now = Date.now }: ClientOptions = {},
): FolioPrismClient {
  const cache = new Map<string, { at: number; value: Promise<Analysis> }>();

  return {
    analysis(mergeShareClasses) {
      const path = `/api/analysis?mergeShareClasses=${mergeShareClasses ? 1 : 0}`;
      const hit = cache.get(path);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = getJson(baseUrl, path, { app: APP, timeoutMs }).then(parseAnalysis);
      value.catch(() => cache.delete(path));
      cache.set(path, { at: now(), value });
      return value;
    },
    async drift() {
      return parseDrift(await getJson(baseUrl, "/api/drift", { app: APP, timeoutMs, notFound: DRIFT_NEEDS_NEWER }));
    },
    async exposure(ticker) {
      const path = `/api/exposure?ticker=${encodeURIComponent(ticker)}&mergeShareClasses=0`;
      try {
        const doc = parseExposure(await getJson(baseUrl, path, { app: APP, timeoutMs, notFound: EXPOSURE_NEEDS_NEWER }));
        const wanted = normalizeTicker(ticker);
        const result =
          doc.results.find((r) => normalizeTicker(r.ticker) === wanted) ??
          doc.results.find((r) => r.mergedWith.some((m) => normalizeTicker(m) === wanted));
        if (!result) {
          const got = doc.results.map((r) => r.ticker).join(", ") || "no ticker";
          throw new PrismAppError(`FolioPrism answered for ${got}, not for the requested ${ticker}`);
        }
        return { result, coveragePct: doc.coveragePct };
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },
  };
}
