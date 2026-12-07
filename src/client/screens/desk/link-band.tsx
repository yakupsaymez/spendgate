import { useState } from "react";
import { useI18n } from "../../i18n/provider";
import { Button } from "../../ui/controls";

/**
 * A2: the raw approval link exists only here, in memory, shown once. It cannot be closed before it
 * was copied, by the button or by hand from the field (DESIGN §6.11).
 */
export function LinkBand({ link, onClose }: { link: string; onClose: () => void }) {
  const { t } = useI18n();
  // The server returns a path; the approver needs a link that opens on its own.
  const url = link.startsWith("/") ? `${window.location.origin}${link}` : link;
  const b = t.desk.band;
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => {
        setCopied(true);
        setNote(b.copied);
      },
      () => setNote(b.copyFailed),
    );
  return (
    <section id="link-band" aria-labelledby="lb-h">
      <h2 id="lb-h" className="lb-title">
        {b.title}
      </h2>
      <input
        className="code lb-link"
        readOnly
        value={url}
        aria-label={b.linkLabel}
        onFocus={(e) => e.currentTarget.select()}
        onCopy={() => {
          setCopied(true);
          setNote(b.copied);
        }}
      />
      <Button small variant="primary" onClick={copy}>
        {copied ? t.common.actions.copyLink.done : t.common.actions.copyLink.label}
      </Button>
      <Button
        small
        aria-disabled={!copied}
        aria-describedby={copied ? undefined : "lb-must"}
        onClick={() => (copied ? onClose() : setNote(b.copyFirst))}
      >
        {t.common.actions.close.label}
      </Button>
      {!copied && (
        <span id="lb-must" className="mute">
          {b.mustCopy}
        </span>
      )}
      <span className="visually-hidden" role="status">
        {note}
      </span>
    </section>
  );
}
