/**
 * Thrown when PrimePay returns an error, or a response the SDK cannot read.
 *
 * C# comparison: this is like a custom `PrimePayException : Exception`.
 * Catch it with `instanceof`, the JavaScript version of `catch (PrimePayException e)`:
 *
 * ```ts
 * try {
 *   await client.getPayment("TXN-123");
 * } catch (err) {
 *   if (err instanceof PrimePayError) console.log(err.code, err.statusCode, err.requestId);
 *   else throw err;
 * }
 * ```
 *
 * Invalid arguments are NOT reported with this class: the SDK throws a plain `TypeError`
 * (think `ArgumentException`) before anything is sent.
 */
export class PrimePayError extends Error {
  // `readonly` is like a C# get-only property. `?:` would mean optional; here we use
  // `| undefined` so the property always exists, even when it has no value.
  /** PrimePay's error code, such as "payment_not_found", if it sent one. */
  readonly code: string | undefined;
  /** The HTTP status code, if there was a response. */
  readonly statusCode: number | undefined;
  /** The `x-request-id` response header, if PrimePay sent one. Quote it to PrimePay support. */
  readonly requestId: string | undefined;
  /** The parsed JSON response, or the raw text if it was not JSON. */
  readonly body: unknown;

  constructor(
    message: string,
    options: { code?: string; statusCode?: number; requestId?: string; body?: unknown } = {},
  ) {
    super(message);
    // Shows "PrimePayError: ..." instead of "Error: ..." in stack traces and logs.
    this.name = "PrimePayError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.requestId = options.requestId;
    this.body = options.body;
  }
}

/**
 * Builds a PrimePayError from a failed (HTTP 4xx/5xx) response.
 *
 * PrimePay sends errors in one of two shapes:
 *   { "error": { "code": "...", "message": "..." } }
 *   { "code": "...", "message": "..." }
 * Anything else (HTML from a proxy, an empty body) still becomes a PrimePayError,
 * with the raw text in `body`.
 */
export function errorFromResponse(statusCode: number, requestId: string | undefined, text: string): PrimePayError {
  const body = parseJson(text);
  let message: unknown;
  let code: unknown;

  if (isObject(body)) {
    const error = body["error"];
    if (isObject(error)) {
      message = error["message"];
      code = error["code"];
    } else if (typeof error === "string") {
      message = error;
    }
    // A top-level message/code wins when both are present, matching the Python SDK.
    message = body["message"] || message;
    code = body["code"] || code;
  }

  return new PrimePayError(
    message ? String(message) : `PrimePay request failed with HTTP ${statusCode}.`,
    {
      code: code === undefined || code === null ? undefined : String(code),
      statusCode,
      requestId,
      body: body === undefined ? text : body,
    },
  );
}

/** Parses JSON, returning `undefined` instead of throwing when the text is not JSON. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * A "type guard": when it returns true, TypeScript treats `value` as an object with string keys
 * inside the `if`. C# does the same with `if (value is Dictionary<string, object> dict)`.
 */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
