import { useState } from "react";
import type { ApproverRole } from "../../../contracts/budget";
import { useI18n } from "../../i18n/provider";
import { Button } from "../../ui/controls";

/** One raw link of a SUBMIT or resend response, with who it goes to (ADR-0011). */
export type BandLink = { role: ApproverRole; recipient: string; approvalLink: string };

// The server returns a path; the approver needs a link that opens on its own.
const absolute = (link: string) =>
  link.startsWith("/") ? `${window.location.origin}${link}` : link;

/**
 * A2 + ADR-0011: the raw approval links exist only here, in memory, shown once. The band cannot
 * be closed before every link was copied, by its button or by hand from the field (DESIGN §6.2).
 * One link keeps the v2 band exactly; a backup approver adds a row per recipient.
 */
export function LinkBand({ links, onClose }: { links: BandLink[]; onClose: () => void }) {
  const { t } = useI18n();
  const b = t.desk.band;
  const many = links.length > 1;
  const [copied, setCopied] = useState<ReadonlySet<number>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const all = copied.size === links.length;
  const mark = (i: number) =>
    setCopied((prev) => {
      const next = new Set(prev).add(i);
      setNote(next.size === links.length ? b.copied : b.copiedOne);
      return next;
    });
  const copy = (i: number, url: string) =>
    navigator.clipboard.writeText(url).then(
      () => mark(i),
      () => setNote(b.copyFailed),
    );

  const field = (link: BandLink, i: number) => {
    const url = absolute(link.approvalLink);
    const role = t.desk.delivery.roles[link.role];
    return (
      <>
        <input
          className="code lb-link"
          readOnly
          value={url}
          aria-label={many ? b.linkOf(role, link.recipient) : b.linkLabel}
          onFocus={(e) => e.currentTarget.select()}
          onCopy={() => mark(i)}
        />
        <Button small variant="primary" onClick={() => copy(i, url)}>
          {copied.has(i) ? t.common.actions.copyLink.done : t.common.actions.copyLink.label}
        </Button>
      </>
    );
  };

  return (
    <section id="link-band" className={many ? "lb-many" : undefined} aria-labelledby="lb-h">
      <h2 id="lb-h" className="lb-title">
        {many ? b.titleMany : b.title}
      </h2>
      {many
        ? links.map((link, i) => (
            <div className="lb-row" key={link.role}>
              <span className="lb-who">
                {t.desk.delivery.roles[link.role]} · {link.recipient}
              </span>
              {field(link, i)}
            </div>
          ))
        : links[0] && field(links[0], 0)}
      <Button
        small
        aria-disabled={!all}
        aria-describedby={all ? undefined : "lb-must"}
        onClick={() => (all ? onClose() : setNote(many ? b.copyAllFirst : b.copyFirst))}
      >
        {t.common.actions.close.label}
      </Button>
      {!all && (
        <span id="lb-must" className="mute">
          {many ? b.mustCopyAll : b.mustCopy}
        </span>
      )}
      <span className="visually-hidden" role="status">
        {note}
      </span>
    </section>
  );
}
