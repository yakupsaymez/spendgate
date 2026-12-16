import type { Db } from "../db/client";
import type { EmailSenderPort } from "./email";
import { log } from "./log";
import { describeError } from "./log-safe";
import { type DeliveryReport, deliverOutbox } from "./outbox-store";
import type { RateLimiter } from "./security";
import { purgeExpiredSessions } from "./session";
import { expireDueReservations } from "./sla-store";

type WorkerDeps = {
  db: Db;
  sender: EmailSenderPort;
  appOrigin: string;
  limiter?: RateLimiter;
  now?: () => Date;
};

export type TickReport = {
  expired: string[];
  delivery: DeliveryReport | null;
  purged: number | null;
  /** Names of the steps that threw; the others still ran. */
  errors: string[];
};

/**
 * SYSTEM worker (A4, AC11.1, AC11.2, #3). A round still running is never re-entered (`tick`
 * answers null), and each step fails on its own, so one error never stops the interval or the
 * other steps.
 */
export function createWorker(deps: WorkerDeps) {
  const clock = deps.now ?? (() => new Date());
  let running = false;

  async function step<T>(name: string, errors: string[], run: () => Promise<T>): Promise<T | null> {
    try {
      return await run();
    } catch (err) {
      errors.push(name);
      // AC20.2: an SMTP or SQL error can quote an address or a row; name and code only.
      log("error", "worker step failed", { step: name, err: describeError(err) });
      return null;
    }
  }

  async function tick(): Promise<TickReport | null> {
    if (running) return null;
    running = true;
    try {
      const errors: string[] = [];
      const expired =
        (await step("expire", errors, () =>
          expireDueReservations(deps.db, clock(), { skipLocked: true }),
        )) ?? [];
      const delivery = await step("deliver", errors, () =>
        deliverOutbox(deps.db, deps.sender, deps.appOrigin, clock()),
      );
      const purged = await step("purge", errors, () => purgeExpiredSessions(deps.db, clock()));
      deps.limiter?.prune(clock().getTime());
      return { expired, delivery, purged, errors };
    } finally {
      running = false;
    }
  }

  return { tick };
}
