// Slice 24 seal drill: every port the drill, the gates or the v2 tests open must be free before a
// stage starts. A taken one would make a test talk to somebody else's server.
import { connect } from "node:net";
import { FREE_PORTS } from "./names.mjs";

const answers = (host, port) =>
  new Promise((done) => {
    const socket = connect({ host, port });
    const end = (taken) => {
      socket.destroy();
      done(taken);
    };
    socket.setTimeout(1_000, () => end(false));
    socket.once("connect", () => end(true));
    socket.once("error", () => end(false));
  });

/** Throws with the list of ports that answer on loopback, IPv4 or IPv6. */
export async function assertPortsFree(ports = FREE_PORTS) {
  const taken = [];
  for (const port of ports) {
    if ((await answers("127.0.0.1", port)) || (await answers("::1", port))) taken.push(port);
  }
  if (taken.length > 0) throw new Error(`port dolu: ${taken.join(", ")}`);
}
