import { randomUUID } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { routePath } from "hono/route";
import type { Env, SessionUser } from "./session";

/**
 * ADR-0014: the API process writes one JSON object per line: `time`, `level`, `msg`, then fields.
 * A field is a plain scalar, so no object (an error, a row, a request) is ever serialized whole;
 * errors go through `describeError` first (ADR-0013 §8). The CLIs under src/db stay plain text.
 */
/** An undefined field is left out of the line (JSON.stringify drops it). */
export type LogField = string | number | boolean | null | undefined;
type Level = "info" | "warn" | "error";

export function log(level: Level, msg: string, fields: Record<string, LogField> = {}): void {
  const head = { time: new Date().toISOString(), level, msg };
  // The fixed keys go first and win: a field cannot overwrite them.
  const line = JSON.stringify(Object.assign({ ...head }, fields, head));
  if (level === "info") console.log(line);
  else console.error(line);
}

/**
 * AC21.5: one line per request. `path` is the template of the route that answered
 * (`hono/route` `routePath(c)`, read after `next()`: Hono leaves `routeIndex` on the deepest
 * handler it ran, `compose.js:32`), never `c.req.path` or the query, so a token in
 * `/approve/<t>`, `/approvals/<t>` or `?approval=<t>` never reaches the log. The user is logged by
 * id only. The id is minted here; a client's X-Request-Id is never read.
 */
export const requestLog = createMiddleware<Env>(async (c, next) => {
  const requestId = randomUUID();
  c.set("requestId", requestId);
  const started = performance.now();
  // compose() turns every thrown Error into onError's 500; only a non-Error value escapes next(),
  // and node-server answers that with 500 while c.res still holds the default 200.
  let escaped = true;
  try {
    await next();
    escaped = false;
  } finally {
    const status = escaped ? 500 : c.res.status;
    c.header("X-Request-Id", requestId);
    const user = c.get("user") as SessionUser | undefined;
    log(status >= 500 ? "error" : "info", "request", {
      requestId,
      method: c.req.method,
      path: routePath(c) || "unmatched",
      status,
      durationMs: Math.round(performance.now() - started),
      ...(user ? { userId: user.id } : {}),
    });
  }
});
