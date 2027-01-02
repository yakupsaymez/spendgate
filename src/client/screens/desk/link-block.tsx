import "./row-actions.css";
import { useEffect, useId, useRef, useState } from "react";
import type { ApproverRole } from "../../../contracts/budget";
import { useI18n } from "../../i18n/provider";
import { SvButton } from "../../ui/savak";
import type { ShownLinks } from "./use-link-lock";

/** One raw link of a SUBMIT or resend response, with who it goes to (ADR-0011). */
export type BandLink = { role: ApproverRole; recipient: string; approvalLink: string };

// The server returns a path; the approver needs a link that opens on its own.
const absolute = (link: string) =>
  link.startsWith("/") ? `${window.location.origin}${link}` : link;

/**
 * The approval links in their document's row, each under its role and address, one or two alike
 * (#95). Close stays shut until every link was copied, by its button or by hand from the field.
 */
export function LinkBlock({
  shown,
  onCopied,
  onFailed,
  onClose,
}: {
  shown: ShownLinks;
  onCopied: (i: number) => void;
  onFailed: (i: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const b = t.desk.band;
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const [note, setNote] = useState("");
  const next = shown.links.findIndex((_, i) => !shown.copied.includes(i));
  const all = next < 0;
  const toNext = () => box.current?.querySelector<HTMLElement>('[data-copy="next"]')?.focus();

  // On arrival, and again when the row moved to another group and this was drawn anew.
  useEffect(() => {
    const here = box.current;
    const target = here?.querySelector<HTMLElement>('[data-copy="next"], [data-close]');
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  }, []);

  const copied = (i: number) => {
    const left = shown.links.length - new Set([...shown.copied, i]).size;
    setNote(left > 0 ? b.copiedOne : b.copied);
    onCopied(i);
  };
  const copy = (i: number, url: string) => {
    const written = navigator.clipboard?.writeText(url) ?? Promise.reject();
    written.then(
      () => copied(i),
      () => {
        onFailed(i);
        // Selected on focus, ready to be copied by hand.
        box.current?.querySelector<HTMLInputElement>(`[data-link="${i}"]`)?.focus();
      },
    );
  };

  return (
    <section ref={box} className="sv-links" aria-labelledby={`${id}-h`}>
      <h4 id={`${id}-h`}>{shown.resent ? b.resent[shown.resent] : b.submitted}</h4>
      {shown.links.map((link, i) => {
        const url = absolute(link.approvalLink);
        const who = t.desk.detail.recipient(t.desk.board.roles[link.role], link.recipient);
        const done = shown.copied.includes(i);
        return (
          <div className="sv-link-row" key={link.role}>
            <p>{who}</p>
            <div className="sv-link-field">
              <input
                className="sv-input sv-code"
                data-link={i}
                readOnly
                value={url}
                aria-label={`${b.linkLabel}: ${who}`}
                onFocus={(e) => e.currentTarget.select()}
                onCopy={() => copied(i)}
              />
              <SvButton
                size="small"
                tone={done ? "light" : "ink"}
                data-copy={i === next ? "next" : undefined}
                onClick={() => copy(i, url)}
              >
                {done ? t.common.actions.copyLink.done : t.common.actions.copyLink.label}
              </SvButton>
            </div>
            {shown.failed.includes(i) && (
              <p className="sv-stop" role="alert">
                {b.copyFailed}
              </p>
            )}
          </div>
        );
      })}
      <p id={`${id}-once`} className="sv-soft">
        {b.once}
      </p>
      <p>
        <SvButton
          size="small"
          tone="light"
          data-close=""
          aria-disabled={!all}
          aria-describedby={`${id}-once`}
          onClick={() => (all ? onClose() : toNext())}
        >
          {t.common.actions.close.label}
        </SvButton>
      </p>
      <span className="visually-hidden" role="status">
        {note}
      </span>
    </section>
  );
}
