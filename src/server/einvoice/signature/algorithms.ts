// ADR-0016 §3: the only algorithms a signature may use. SHA-1 anywhere is WEAK_ALGORITHM; any
// other unknown URI is a profile error. xml-crypto has no ECDSA and no SHA-384, so they are
// registered here on Node's crypto (XML DSig ECDSA values are r‖s: IEEE P1363).
import { createHash, createPublicKey, type KeyLike, KeyObject, verify } from "node:crypto";
import type { HashAlgorithm, SignedXml } from "xml-crypto";

const MORE = "http://www.w3.org/2001/04/xmldsig-more#";

export const SIGNATURE_METHODS: Readonly<Record<string, { hash: string; key: "rsa" | "ec" }>> = {
  [`${MORE}rsa-sha256`]: { hash: "sha256", key: "rsa" },
  [`${MORE}rsa-sha384`]: { hash: "sha384", key: "rsa" },
  [`${MORE}rsa-sha512`]: { hash: "sha512", key: "rsa" },
  [`${MORE}ecdsa-sha256`]: { hash: "sha256", key: "ec" },
  [`${MORE}ecdsa-sha384`]: { hash: "sha384", key: "ec" },
  [`${MORE}ecdsa-sha512`]: { hash: "sha512", key: "ec" },
};

export const DIGEST_METHODS: Readonly<Record<string, string>> = {
  "http://www.w3.org/2001/04/xmlenc#sha256": "sha256",
  [`${MORE}sha384`]: "sha384",
  "http://www.w3.org/2001/04/xmlenc#sha512": "sha512",
};

export const C14N_METHODS: ReadonlySet<string> = new Set([
  "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
  "http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments",
  "http://www.w3.org/2001/10/xml-exc-c14n#",
  "http://www.w3.org/2001/10/xml-exc-c14n#WithComments",
]);

export const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";

const WEAK_METHODS: ReadonlySet<string> = new Set([
  "http://www.w3.org/2000/09/xmldsig#rsa-sha1",
  "http://www.w3.org/2000/09/xmldsig#dsa-sha1",
  `${MORE}ecdsa-sha1`,
  "http://www.w3.org/2000/09/xmldsig#sha1",
]);

type AlgorithmVerdict = "OK" | "WEAK_ALGORITHM" | "PROFILE";

export function judge(
  uri: string | null,
  allowed: Readonly<Record<string, unknown>>,
): AlgorithmVerdict {
  if (uri !== null && Object.hasOwn(allowed, uri)) return "OK";
  return uri !== null && WEAK_METHODS.has(uri) ? "WEAK_ALGORITHM" : "PROFILE";
}

const asKeyObject = (key: KeyLike): KeyObject =>
  key instanceof KeyObject ? key : createPublicKey(key);

function signatureAlgorithm(uri: string, hash: string, key: "rsa" | "ec") {
  return class {
    getAlgorithmName = () => uri;
    getSignature = () => {
      throw new Error("verification only");
    };
    verifySignature = (material: string, publicKey: KeyLike, value: string): boolean =>
      verify(
        hash,
        Buffer.from(material, "utf8"),
        key === "ec" ? { key: asKeyObject(publicKey), dsaEncoding: "ieee-p1363" } : publicKey,
        Buffer.from(value, "base64"),
      );
  };
}

function hashAlgorithm(uri: string, hash: string) {
  return class implements HashAlgorithm {
    getAlgorithmName = () => uri as ReturnType<HashAlgorithm["getAlgorithmName"]>;
    getHash = (xml: string) => createHash(hash).update(xml, "utf8").digest("base64");
  };
}

/** Replaces the library's tables, so nothing outside this allowlist can ever be verified. */
export function restrictAlgorithms(sig: SignedXml): void {
  const signatures = Object.entries(SIGNATURE_METHODS).map(([uri, m]) => [
    uri,
    signatureAlgorithm(uri, m.hash, m.key),
  ]);
  sig.SignatureAlgorithms = Object.fromEntries(signatures) as SignedXml["SignatureAlgorithms"];
  sig.HashAlgorithms = Object.fromEntries(
    Object.entries(DIGEST_METHODS).map(([uri, hash]) => [uri, hashAlgorithm(uri, hash)]),
  ) as SignedXml["HashAlgorithms"];
}
