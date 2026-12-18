import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";

/** A local HTTP receiver that counts heartbeat requests (AC22.7 tests). */
export async function startBeatReceiver() {
  let hits = 0;
  const server = createHttpServer((req, res) => {
    hits += 1;
    req.resume();
    res.end("OK");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    count: () => hits,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
