import type { Role } from "../api";
import { useI18n } from "../i18n/provider";
import { useOpenDocument } from "../route";
import { KocanSplit } from "../ui/kocan";
import { Stack } from "../ui/layout";
import { DocumentSheet } from "./document-sheet";
import { EnvelopePanel } from "./envelopes";
import { StubList } from "./stub-list";
import { UploadForm } from "./upload-form";

/** OPERATOR works the desk; FINANCE sees the envelopes above the same stub/sheet split. */
export function Workspace({ role }: { role: Role }) {
  const { t } = useI18n();
  const [openId, open] = useOpenDocument();
  const isOperator = role === "OPERATOR";
  return (
    <Stack gap={6}>
      {!isOperator && <EnvelopePanel />}
      <KocanSplit
        sheetOpen={openId !== null}
        stubLabel={t.documents.stubLabel}
        sheetLabel={t.documents.sheetLabel}
        stub={
          <Stack gap={5}>
            {isOperator && <UploadForm onUploaded={open} />}
            <StubList role={role} openId={openId} onOpen={open} />
          </Stack>
        }
        sheet={
          openId ? (
            <DocumentSheet key={openId} id={openId} role={role} onClose={() => open(null)} />
          ) : (
            <p className="muted sheet-empty">{t.documents.noSelection}</p>
          )
        }
      />
    </Stack>
  );
}
