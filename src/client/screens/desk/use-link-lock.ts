import { useEffect, useState } from "react";
import type { ApproverRole } from "../../../contracts/budget";
import type { BandLink } from "./link-block";

/** The links of one submit or resend, and which of them left the screen's memory for the clipboard. */
export type ShownLinks = {
  docId: string;
  links: readonly BandLink[];
  /** Whom a resend went to; null after a submit. */
  resent: ApproverRole | null;
  copied: readonly number[];
  failed: readonly number[];
};

type Url = {
  url: URLSearchParams;
  setUrl: (patch: Record<string, string | null>, replace?: boolean) => void;
};

/**
 * AC29.6: until every link is copied, and while a request is in flight, the row that holds it stays
 * open. The links live only here, in memory (A2).
 */
export function useLinkLock({ url, setUrl, sending }: Url & { sending: string | null }) {
  const [shown, setShown] = useState<ShownLinks | null>(null);
  const uncopied = shown !== null && shown.copied.length < shown.links.length;
  const holder = uncopied ? shown.docId : sending;

  // The browser's own back and forward cannot be refused, only undone.
  const away = holder !== null && (url.get("doc") !== holder || url.get("open") === "1");
  useEffect(() => {
    if (away) setUrl({ doc: holder, open: null }, true);
  }, [away, holder, setUrl]);

  /** True when what was asked for has to wait; the focus goes to the link still to be copied. */
  const held = () => {
    if (holder === null) return false;
    document.querySelector<HTMLElement>('.sv-desk [data-copy="next"]')?.focus();
    return true;
  };

  return {
    shown,
    held,
    show: (docId: string, links: readonly BandLink[], resent: ApproverRole | null) =>
      setShown({ docId, links, resent, copied: [], failed: [] }),
    copied: (i: number) =>
      setShown(
        (s) =>
          s && {
            ...s,
            copied: s.copied.includes(i) ? s.copied : [...s.copied, i],
            failed: s.failed.filter((f) => f !== i),
          },
      ),
    failed: (i: number) =>
      setShown((s) => s && { ...s, failed: s.failed.includes(i) ? s.failed : [...s.failed, i] }),
    close: () => setShown(null),
    /** Leaving a row whose links are all copied drops them: they are shown once. */
    forget: () => {
      if (!uncopied) setShown(null);
    },
  };
}
