import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { killApprovalEmails } from "../src/db/dev-dead-approval";
import { outboxMessages } from "../src/db/schema";
import { OUTBOX_MAX_ATTEMPTS } from "../src/domain/outbox";
import { approvers, BACKUP_EMAIL } from "./approvers";
import { setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);

const cli = (env: Record<string, string>, args: string[]) =>
  spawnSync("node_modules/.bin/tsx", ["src/db/dev-dead-approval.ts", ...args], {
    env: { PATH: process.env.PATH, ...env },
    encoding: "utf8",
    timeout: 30_000,
  });
const SOME_ID = "00000000-0000-4000-8000-000000000001";

describe("dev:dead-approval (Slice 18 live-check helper)", () => {
  it("refuses NODE_ENV=production before touching any database", () => {
    const run = cli({ NODE_ENV: "production", DATABASE_URL: "postgres://localhost:1/x" }, [
      SOME_ID,
    ]);
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("NODE_ENV=production");
  });

  it("refuses any database but spendgate_dev", () => {
    const run = cli({ DATABASE_URL: process.env.DATABASE_URL as string }, [SOME_ID]);
    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/spendgate_dev/);
  });

  it("refuses while another document has a pending email, writing nothing", async () => {
    const one = await a.reserved(2030);
    await a.reserved(2030);
    const before = await a.outboxOf(one.id);
    await expect(killApprovalEmails(h.conn.db, one.id, new Date())).rejects.toThrow(
      /other pending/,
    );
    expect(await a.outboxOf(one.id)).toEqual(before);
  });

  it("closes the document's rows exactly like the worker's last failure would", async () => {
    // Close every other pending row first, as the live check's precondition requires.
    await h.conn.db
      .update(outboxMessages)
      .set({ nextAttemptAt: null, lastError: "TOKEN_INACTIVE" })
      .where(eq(outboxMessages.attemptCount, 0));
    await a.setBackup(BACKUP_EMAIL);
    const r = await a.reserved(2031);
    await a.setBackup(null);

    const recipients = await killApprovalEmails(h.conn.db, r.id, new Date());
    expect(recipients).toHaveLength(2);
    for (const row of await a.outboxOf(r.id)) {
      expect(row).toMatchObject({
        attemptCount: OUTBOX_MAX_ATTEMPTS,
        nextAttemptAt: null,
        sentAt: null,
      });
    }
    const desk = await h.client.desk.$get({}, { headers: { cookie: h.operatorCookie } });
    const row = (await desk.json()).find((x) => x.id === r.id);
    expect(row?.deliveryFailures.map((f) => f.errorClass)).toEqual(["TIMEOUT", "TIMEOUT"]);
  });
});
