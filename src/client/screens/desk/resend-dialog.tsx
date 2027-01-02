import { useState } from "react";
import type { ApproverRole } from "../../../contracts/budget";
import type { DeskRow } from "../../../contracts/desk";
import { errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { useResend } from "../../queries/documents";
import { ConfirmDialog } from "../../ui/dialog";
import type { BandLink } from "./link-block";

/**
 * ADR-0011 (AC18.2): renew one recipient's link. The undelivered role comes preselected; a role
 * without a usable link is shown but disabled; with no backup there is nothing to choose.
 */
export function ResendDialog({
  row,
  onClose,
  onResent,
}: {
  row: DeskRow;
  onClose: () => void;
  onResent: (link: BandLink) => void;
}) {
  const { t } = useI18n();
  const resend = useResend(row.id);
  const d = t.desk.resendDialog;
  const roles = t.desk.delivery.roles;
  const targets = row.resendTargets;
  const dead = new Set(row.deliveryFailures.map((f) => f.role));
  const initial =
    targets.find((x) => x.usable && dead.has(x.role)) ?? targets.find((x) => x.usable) ?? null;
  const [role, setRole] = useState<ApproverRole | null>(initial?.role ?? null);
  const chosen = targets.find((x) => x.role === role) ?? null;
  return (
    <ConfirmDialog
      title={d.title}
      ok={t.common.actions.resend.label}
      pending={resend.isPending}
      disabled={chosen === null || !chosen.usable}
      error={resend.isError ? errorCodeOf(resend.error) : null}
      onClose={onClose}
      onConfirm={() => {
        if (!role) return;
        resend.mutate(role, {
          onSuccess: (res) => {
            // Same rule as SUBMIT: the link leaves the mutation cache at once (AC18.3).
            resend.reset();
            onResent(res.link);
          },
        });
      }}
    >
      {targets.length > 1 ? (
        <fieldset className="rs-roles">
          <legend>{d.recipient}</legend>
          {targets.map((x) => (
            <label key={x.role} className="rs-role" data-disabled={x.usable ? undefined : ""}>
              <input
                type="radio"
                name="resend-role"
                value={x.role}
                checked={role === x.role}
                disabled={!x.usable}
                onChange={() => setRole(x.role)}
              />
              <span>
                {roles[x.role]} · <span className="code">{x.recipient}</span>
                {!x.usable && <span className="mute"> · {d.noLink}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        chosen && <p>{d.to(chosen.recipient)}</p>
      )}
      <p>{d.note}</p>
    </ConfirmDialog>
  );
}
