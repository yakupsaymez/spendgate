/**
 * AC20.2 / ADR-0013 §8: an error reaches the log as its class name and code only. A PostgreSQL
 * message or `detail` can quote a row (`Failing row contains (…, 10000000146, …)`), a database
 * name or a value; an SMTP error can quote the recipient. None of that is ever printed.
 */
export class SafeMessageError extends Error {
  // A message built only from fixed text and non-personal identifiers (journal tags, step names).
  override name = "SafeMessageError";
}

/** Class name, then `code=` when it is a short token; wrappers (Drizzle) add their `cause`. */
export function describeError(err: unknown, depth = 0): string {
  if (err instanceof SafeMessageError) return err.message;
  if (!(err instanceof Error)) return typeof err;
  const ctor = err.constructor?.name;
  const name = ctor && ctor !== "Error" ? ctor : err.name;
  const code = (err as { code?: unknown }).code;
  const own = typeof code === "string" && /^[A-Za-z0-9_]{1,32}$/.test(code) ? ` code=${code}` : "";
  const cause =
    depth < 3 && err.cause !== undefined ? ` <- ${describeError(err.cause, depth + 1)}` : "";
  return `${name}${own}${cause}`;
}
