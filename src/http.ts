/** An error from a Prism app, with a message fit to show the user as-is. */
export class PrismAppError extends Error {
  name = "PrismAppError";

  /** True when the app never answered: refused connection or timeout. */
  constructor(
    message: string,
    readonly unreachable = false,
  ) {
    super(message);
  }
}

/** The app answered, but not in the shape this server expects. */
export class FormatMismatchError extends PrismAppError {
  name = "FormatMismatchError";
}

/** The app answered 404 and the caller supplied the message to show for it; `body` is the JSON it sent, if any. */
export class NotFoundError extends PrismAppError {
  name = "NotFoundError";

  constructor(
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

export interface GetOptions {
  app: string;
  timeoutMs: number;
  /** Message to use instead of the generic one when the app answers 404. */
  notFound?: string;
}

function connectionError(error: unknown, url: URL, { app, timeoutMs }: GetOptions): PrismAppError {
  if (error instanceof Error && error.name === "TimeoutError") {
    return new PrismAppError(`${app} on ${url.host} didn't answer within ${timeoutMs / 1000} s`, true);
  }
  return new PrismAppError(`${app} isn't running on ${url.host}`, true);
}

/** GET a JSON document from a Prism app over the network. This client never sends any other method. */
export async function networkJson(baseUrl: string, path: string, options: GetOptions): Promise<unknown> {
  const url = new URL(path, baseUrl);
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", signal: AbortSignal.timeout(options.timeoutMs) });
  } catch (error) {
    throw connectionError(error, url, options);
  }
  if (response.status === 404 && options.notFound) throw new NotFoundError(options.notFound, await response.json().catch(() => undefined));
  if (!response.ok) throw new PrismAppError(`${options.app} returned HTTP ${response.status} for ${url.pathname}`);
  try {
    return await response.json();
  } catch (error) {
    throw error instanceof Error && error.name === "TimeoutError"
      ? connectionError(error, url, options)
      : new PrismAppError(`${options.app} returned invalid JSON`);
  }
}

export type JsonSource = typeof networkJson;

let source: JsonSource = networkJson;

/** Choose where every request is answered from; the server does this once at start-up. */
export function setJsonSource(next: JsonSource): void {
  source = next;
}

/** GET a JSON document from a Prism app, from the network or, in demo mode, from bundled captures. */
export const getJson: JsonSource = (baseUrl, path, options) => source(baseUrl, path, options);
