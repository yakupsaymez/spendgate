import { useState } from "react";
import type { Role } from "../api";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useDocument, useDocuments } from "../queries/documents";
import { inGroup, STATUS_GROUPS, type StatusGroup } from "../status-groups";
import { Button } from "../ui/controls";
import { Cluster, Stack } from "../ui/layout";
import { Amount, StatusMark } from "../ui/marks";
import { ErrorNotice, Loading } from "../ui/notice";
import { AuditTrail } from "./audit-trail";

/**
 * The stub column (L1): one stub per document with its mark and net amount. The open document's
 * stub unfolds into its carbon copy, the audit trail, which only ever grows.
 */
export function StubList({
  role,
  openId,
  onOpen,
}: {
  role: Role;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const list = useDocuments();
  const [group, setGroup] = useState<StatusGroup>(role === "FINANCE" ? "ledger" : "all");

  if (list.isError) return <ErrorNotice code={errorCodeOf(list.error)} />;
  if (!list.data) return <Loading />;
  const all = list.data;
  // The open stub stays in view even after its document moves to another group.
  const rows = all.filter((d) => inGroup(d.status, group) || d.id === openId);

  return (
    <Stack gap={3}>
      <fieldset className="segment-field">
        <legend className="field-label">{t.documents.filters.label}</legend>
        <div className="segment">
          {STATUS_GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              className="segment-option"
              aria-pressed={group === g}
              onClick={() => setGroup(g)}
            >
              <span>{t.documents.filters[g]}</span>{" "}
              <span className="segment-count figure">
                {all.filter((d) => inGroup(d.status, g)).length}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      {all.length === 0 ? (
        <EmptyInvitation role={role} />
      ) : rows.length === 0 ? (
        <Cluster gap={3} className="empty">
          <p>{t.documents.list.emptyGroup}</p>
          <Button onClick={() => setGroup("all")}>{t.common.actions.showAll.label}</Button>
        </Cluster>
      ) : (
        <ol className="stub-list" aria-label={t.documents.list.caption}>
          {rows.map((d) => (
            <li key={d.id} className={d.id === openId ? "stub-item stub-item--open" : "stub-item"}>
              <button
                type="button"
                className="stub-row"
                aria-current={d.id === openId ? "true" : undefined}
                onClick={() => onOpen(d.id)}
              >
                <span className="stub-file">{d.fileName}</span>
                <StatusMark status={d.status} reason={d.quarantineReason} />
                <Amount minor={d.netMinor} />
              </button>
              {d.id === openId && <OpenStubRecord id={d.id} />}
            </li>
          ))}
        </ol>
      )}
    </Stack>
  );
}

function OpenStubRecord({ id }: { id: string }) {
  const detail = useDocument(id);
  return detail.data ? <AuditTrail audit={detail.data.audit} /> : null;
}

/** An empty stub invites exactly one next step. */
function EmptyInvitation({ role }: { role: Role }) {
  const { t } = useI18n();
  return role === "OPERATOR" ? (
    <p className="empty">
      <a href="#upload-file">{t.documents.list.emptyAll}</a>
    </p>
  ) : (
    <p className="empty">
      <a href="#limit-form">{t.documents.list.emptyLedger}</a>
    </p>
  );
}
