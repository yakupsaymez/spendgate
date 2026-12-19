import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** AC21.6 test certificates, made with openssl per run inside `dir`. */
export function tlsFixtures(dir: string, host: string) {
  const path = (name: string) => join(dir, name);

  function openssl(...args: string[]) {
    const res = spawnSync("openssl", args, { cwd: dir, encoding: "utf8" });
    if (res.status !== 0) throw new Error(`openssl ${args[0]}: ${res.stderr}`);
  }

  /** A root valid for `rootDays`, and a leaf for `host` it signed. */
  function makeCa(name: string, rootDays: number) {
    openssl(
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      `${name}-root.key`,
      "-out",
      `${name}-root.crt`,
      "-days",
      String(rootDays),
      "-subj",
      `/CN=${name} Test Root`,
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-addext",
      "keyUsage=critical,keyCertSign",
    );
    openssl(
      "req",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      `${name}-leaf.key`,
      "-out",
      `${name}-leaf.csr`,
      "-subj",
      `/CN=${host}`,
    );
    writeFileSync(path(`${name}-ext.cnf`), `subjectAltName=DNS:${host}\n`);
    openssl(
      "x509",
      "-req",
      "-in",
      `${name}-leaf.csr`,
      "-CA",
      `${name}-root.crt`,
      "-CAkey",
      `${name}-root.key`,
      "-CAcreateserial",
      "-out",
      `${name}-leaf.crt`,
      "-days",
      "1",
      "-extfile",
      `${name}-ext.cnf`,
    );
  }

  return { path, makeCa };
}
