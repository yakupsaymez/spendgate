import "./signature.css";
import type { SignatureTrust } from "../../../contracts/documents";
import type { SignatureNoteGroup } from "../../../domain/einvoice-signature";
import { useI18n } from "../../i18n/provider";
import { CheckGlyph } from "../../ui/glyphs";
import { Code } from "../../ui/marks";

/**
 * Slice 23 (ADR-0016 §4, §8, §11; PRODUCT SG4–SG6): a document's signature as the detail
 * (staff) or the approver view carries it; null for NOT_CHECKED, which shows nothing at all.
 */
export type SignatureView = {
  status: string;
  trust: SignatureTrust | null;
  signerName: string | null;
  signerId: string | null;
  /** Staff detail only: the approver never receives the certificate serial (SG6). */
  signerCertSerial?: string | null;
  noteGroup?: SignatureNoteGroup | null;
  causes?: string[];
};

/** ADR-0016 §9: a chain to the repository test root; no colour (DESIGN §5.8 box). */
export function TestRootMark({ signature }: { signature: SignatureView | null }) {
  const { t } = useI18n();
  if (signature?.trust !== "TEST") return null;
  return <span className="sg-test">{t.documents.einvoice.signature.testRoot}</span>;
}

/** The approver's mark next to "Kapıdan geçti": KamuSM, or the TEST KÖKÜ box. */
export function SignatureMark({ signature }: { signature: SignatureView | null }) {
  const { t } = useI18n();
  if (signature?.status !== "VALID") return null;
  if (signature.trust === "TEST") return <TestRootMark signature={signature} />;
  return (
    <span className="st">
      <CheckGlyph />
      {t.documents.einvoice.signature.validMark}
    </span>
  );
}

/** Desk gate section: one note for the signature, then the raw detail codes (`XmlCauses` form). */
export function SignatureNote({ signature }: { signature: SignatureView | null }) {
  const { t } = useI18n();
  const s = t.documents.einvoice.signature;
  if (!signature) return null;
  if (signature.status === "VALID" && signature.trust) {
    const supplier = signature.trust === "PRODUCTION" ? ` ${s.notSupplier}` : "";
    return <p>{`${s.validNote[signature.trust]}${supplier} ${s.noRevocation}`}</p>;
  }
  const group = signature.noteGroup;
  if (!group) return null;
  const causes = signature.causes ?? [];
  return (
    <>
      <p>{`${s.note[group]} ${s.discardOnly} ${s.noRevocation}`}</p>
      {causes.length > 0 && (
        <ul className="ef-causes" aria-label={s.causes}>
          {causes.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * "Belge bilgisi" rows. The desk adds the status row and the certificate serial; the approver gets
 * the signer only (its status is in the marks row) and the signer-may-differ note after the list.
 */
export function SignatureFacts({
  signature,
  desk,
}: {
  signature: SignatureView | null;
  desk: boolean;
}) {
  const { t } = useI18n();
  const s = t.documents.einvoice.signature;
  if (!signature) return null;
  const group = signature.noteGroup;
  return (
    <>
      {desk && (
        <>
          <dt>{s.label}</dt>
          <dd>
            {signature.status === "VALID" && signature.trust ? (
              <span className="st">
                <CheckGlyph />
                {s.valid[signature.trust]}
              </span>
            ) : (
              group && s.state[group]
            )}
          </dd>
        </>
      )}
      {signature.signerName && (
        <>
          <dt>{s.signer}</dt>
          <dd>{signature.signerName}</dd>
        </>
      )}
      {signature.signerId && (
        <>
          <dt>{s.signerId}</dt>
          <dd>
            <Code>{signature.signerId}</Code>
          </dd>
        </>
      )}
      {desk && signature.signerCertSerial && (
        <>
          <dt>{s.certSerial}</dt>
          <dd>
            <Code>{signature.signerCertSerial}</Code>
          </dd>
        </>
      )}
    </>
  );
}
