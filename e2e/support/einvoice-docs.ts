// e-Fatura uploads for the specs: temel-satis or a named variant, with keys of its own.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { freshEttn, withKeys } from "../../tests/fixtures/einvoice/keys";
import { signInPlace } from "../../tests/fixtures/einvoice/signing/sign";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "../../tests/fixtures/einvoice/synthetic";
import type { Page } from "./test";
import { upload } from "./ui";

const TEMEL = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
let seq = 0;

/** Uploads and opens full screen; signed with the test root unless `sign` is false. */
export async function uploadXml(
  page: Page,
  opts: {
    variant?: string;
    invoiceNo?: string;
    sign?: false;
    edit?: (text: string) => string;
  } = {},
) {
  seq += 1;
  const variant = VARIANTS.find((v) => v.name === opts.variant);
  if (opts.variant && !variant) throw new Error(`no variant ${opts.variant}`);
  const invoiceNo = opts.invoiceNo ?? `SGF2026002330${String(seq).padStart(3, "0")}`;
  const keyed = withKeys(variant ? variantXml(variant) : TEMEL, { invoiceNo, ettn: freshEttn() });
  const text = opts.edit ? opts.edit(keyed) : keyed;
  const file = {
    name: `not-${seq}.xml`,
    mimeType: "application/xml",
    buffer: Buffer.from(opts.sign === false ? text : signInPlace(text)),
  };
  await upload(page, file.name, "Operations", file);
}
