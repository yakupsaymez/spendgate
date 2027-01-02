// Slice 23 D (ADR-0016 §4, §8, §11; PRODUCT SG4–SG6, R1): the signature on the desk and the
// approver screen. The approved copy (Eşik v4 draft, owner corrections 1 and 2) is spelled out
// here on purpose, not read from the dictionary, so a changed sentence fails this spec.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { freshEttn, withKeys } from "../tests/fixtures/einvoice/keys";
import { type SignOptions, signInPlace } from "../tests/fixtures/einvoice/signing/sign";
import { openEnvelope, resetDocuments, setSignerId } from "./support/db";
import { expect, type Locator, test } from "./support/test";
import {
  backToDesk,
  expectStatus,
  list,
  login,
  openDocument,
  openedDocumentId,
  sheet,
  submitForApproval,
  tr,
  upload,
} from "./support/ui";

test.beforeAll(resetDocuments);

const TEMEL = readFileSync(join(process.cwd(), "tests/fixtures/einvoice/temel-satis.xml"), "utf8");
let seq = 0;
/**
 * temel-satis with its own keys, `edit` applied before signing; signed with the test root unless
 * `sign` is false; `tamper` replaces text after signing.
 */
function xml(
  sign: SignOptions | false = {},
  tamper?: [string, string],
  edit: (text: string) => string = (t) => t,
) {
  seq += 1;
  const invoiceNo = `SGF2026002320${String(seq).padStart(3, "0")}`;
  const text = edit(withKeys(TEMEL, { invoiceNo, ettn: freshEttn() }));
  const signed = sign === false ? text : signInPlace(text, sign);
  const bytes = tamper ? signed.replace(tamper[0], tamper[1]) : signed;
  return {
    name: `imza-${seq}.xml`,
    mimeType: "application/xml",
    buffer: Buffer.from(bytes),
  };
}

const NO_REVOCATION = "İptal durumu denetlenmedi.";
const DISCARD_ONLY = "Düzeltilemez; yalnız elden çıkarılır.";
const MISSING_TR =
  "Bu XML imzasız. GİB'den geçen e-Fatura mali mühür ya da e-imzayla imzalıdır; aslını tedarikçiden isteyin.";
const MISSING_EN =
  "This XML is unsigned. An e-Fatura that passed through GİB is signed with a financial seal or an e-signature; ask the supplier for the original.";

const gate = (pane: Locator) => pane.getByRole("region", { name: tr.documents.pane.gate });
const info = (pane: Locator) => pane.getByRole("region", { name: tr.documents.pane.info });
const dt = (scope: Locator, label: string) =>
  scope.locator("dt", { hasText: new RegExp(`^${label}$`) });
const term = (scope: Locator, label: string) =>
  dt(scope, label).locator("xpath=following-sibling::dd[1]");

test("VALID to the test root: TEST KÖKÜ on the desk and the approver screen; no certificate serial for the approver", async ({
  page,
  browser,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  await login(page, E2E_OPERATOR);
  const file = xml();
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "EXTRACTED");
  await expect(pane.locator(".pn-title").getByText("TEST KÖKÜ", { exact: true })).toBeVisible();
  // The open row says it too (Slice 29).
  const id = openedDocumentId(page);
  await backToDesk(page);
  await expect(list(page).getByText("TEST KÖKÜ", { exact: true })).toBeVisible();
  await openDocument(page, id);
  await expect(gate(pane)).toContainText(
    `İmza geçerli: TEST KÖKÜNE bağlı. Gerçek bir mali mühür değildir. ${NO_REVOCATION}`,
  );
  const facts = info(pane);
  await expect(term(facts, "İmza")).toHaveText("Geçerli · TEST KÖKÜ");
  await expect(term(facts, "İmzalayan")).toHaveText("SpendGate Test Tedarikçi A.Ş.");
  await expect(term(facts, "İmzalayan no")).toHaveText("9000000001");
  await expect(term(facts, "Sertifika no")).toHaveText("2FBF13756EB36099");

  const link = await submitForApproval(page);
  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  // BHY 13: the box, not the KamuSM sentence.
  await expect(approval.getByText("TEST KÖKÜ", { exact: true })).toBeVisible();
  await expect(approval).not.toContainText("İmza geçerli");
  await expect(term(approval, "İmzalayan")).toHaveText("SpendGate Test Tedarikçi A.Ş.");
  await expect(term(approval, "İmzalayan VKN")).toHaveText("9000000001");
  await expect(approval).toContainText(`İmzalayan tedarikçi olmayabilir. ${NO_REVOCATION}`);
  await expect(approval).not.toContainText("2FBF13756EB36099");
  await expect(dt(approval, "Sertifika no")).toHaveCount(0);
  await ctx.close();
});

test("an 11-digit signer id is masked on the desk and the approver screen (owner correction 2)", async ({
  page,
  browser,
}) => {
  await login(page, E2E_OPERATOR);
  // The EC leaf (serialNumber 10000000146) chains to the separate EC test root: UNTRUSTED, signer shown.
  const ec = xml({ key: "ec" });
  await upload(page, ec.name, "Operations", ec);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "SIGNATURE_INVALID");
  await expect(term(info(pane), "İmzalayan no")).toHaveText("100******46");
  await expect(pane).not.toContainText("10000000146");
  await expect(gate(pane)).toContainText(
    "İmza sağlam, ama sertifika güvenilen KamuSM köklerine bağlanmıyor ya da imza anında geçerli değildi.",
  );
  await expect(gate(pane).getByRole("list")).toContainText("NO_PATH");

  // Only a VALID document reaches the approver; its signer id stands in for a TCKN.
  const valid = xml();
  await upload(page, valid.name, "Operations", valid);
  await expectStatus(sheet(page), "EXTRACTED");
  const id = openedDocumentId(page);
  await setSignerId(id, "10000000146");
  await openDocument(page, id);
  await expect(term(info(sheet(page)), "İmzalayan no")).toHaveText("100******46");
  const link = await submitForApproval(page);
  const ctx = await browser.newContext();
  const approver = await ctx.newPage();
  await approver.goto(link);
  const approval = approver.getByRole("region", { name: tr.approval.title });
  await expect(term(approval, "İmzalayan TCKN")).toHaveText("100******46");
  await expect(approval).not.toContainText("10000000146");
  await ctx.close();
});

test("MISSING: the corrected note in TR and EN, no generic reason note, only DISCARD", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const file = xml(false);
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "SIGNATURE_INVALID");
  await expect(gate(pane)).toContainText(`${MISSING_TR} ${DISCARD_ONLY} ${NO_REVOCATION}`);
  await expect(gate(pane)).not.toContainText(tr.labels.reason.SIGNATURE_INVALID.note);
  await expect(term(info(pane), "İmza")).toHaveText("İmza yok");
  await expect(dt(info(pane), "İmzalayan")).toHaveCount(0);
  await expect(pane.getByRole("button", { name: tr.common.actions.discard.label })).toBeVisible();
  await expect(pane.getByRole("button", { name: tr.common.actions.submit.label })).toHaveCount(0);

  await page.getByRole("button", { name: tr.common.lang.en }).click();
  const enPane = page.getByRole("region", { name: DICTIONARIES.en.desk.paneLabel });
  await expect(enPane).toContainText(
    `${MISSING_EN} Cannot be corrected; can only be discarded. Revocation status not checked.`,
  );
});

test("TAMPERED: a byte changed after signing shows the note and the raw code", async ({ page }) => {
  await login(page, E2E_OPERATOR);
  const file = xml({}, ["1950.15", "1950.16"]);
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "SIGNATURE_INVALID");
  await expect(gate(pane)).toContainText(
    `İmzadan sonra belgenin içeriği değişmiş: özet ya da imza değeri tutmuyor. ${DISCARD_ONLY} ${NO_REVOCATION}`,
  );
  await expect(gate(pane).getByRole("list", { name: "İmza ayrıntı kodları" })).toContainText(
    "DIGEST_MISMATCH",
  );
  await expect(term(info(pane), "İmza")).toHaveText("Kurcalanmış");
});

// DUR #3 fix 2 (SG4): a tampered document that also fails the extraction contract is PARSE_FAILED,
// which outranks SIGNATURE_INVALID. Owner decision: the gate shows both notes (two problems).
test("PARSE_FAILED and TAMPERED: the reason note and the signature note together, with the code", async ({
  page,
}) => {
  await login(page, E2E_OPERATOR);
  const impossibleDate = (t: string) =>
    t.replace("<cbc:IssueDate>2026-11-20<", "<cbc:IssueDate>2026-02-30<");
  const file = xml(
    { signingTime: "2026-11-20T10:20:00+03:00" },
    ["1950.15", "1950.16"],
    impossibleDate,
  );
  await upload(page, file.name, "Operations", file);
  const pane = sheet(page);
  await expectStatus(pane, "QUARANTINED", "PARSE_FAILED");
  await expect(gate(pane)).toContainText(
    "Bu e-Fatura XML'inin alanları okunamadı. Düzeltilemez; elden çıkarıp tedarikçiden düzeltilmiş XML isteyin.",
  );
  await expect(gate(pane)).not.toContainText(/\bAI\b/);
  await expect(gate(pane)).toContainText(
    `İmzadan sonra belgenin içeriği değişmiş: özet ya da imza değeri tutmuyor. ${DISCARD_ONLY} ${NO_REVOCATION}`,
  );
  await expect(gate(pane).getByRole("list", { name: "İmza ayrıntı kodları" })).toContainText(
    "DIGEST_MISMATCH",
  );
});
