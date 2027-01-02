import { useLayoutEffect, useRef } from "react";
import { formatMoment, sameDayClock } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { clockSuffix } from "../../i18n/tr/suffix";
import { SvButton } from "../../ui/savak";

/** Where the focus goes when the button it was on leaves with the state it belonged to. */
const AFTER_RETRY = [
  ".sv-retry",
  ".sv-desk .sv-group-head",
  ".sv-up button:not(:disabled)",
  ".sv-sec-head h2",
  "#full-back",
];

export function focusAfterRetry() {
  for (const selector of AFTER_RETRY) {
    const target = document.querySelector<HTMLElement>(selector);
    if (target) return target.focus();
  }
}

function Retry({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = box.current;
    return () => {
      // Read now, while it is still in the page; move once the next state is drawn.
      if (node?.contains(document.activeElement)) queueMicrotask(focusAfterRetry);
    };
  }, []);
  return (
    <span ref={box}>
      <SvButton className="sv-retry" onClick={onRetry}>
        {t.desk.states.retry}
      </SvButton>
    </span>
  );
}

/** The last list stays on screen; this says how old it is (MasaDurum4). */
export function ConnectionLost({
  since,
  now,
  onRetry,
}: {
  /** When the last answer came, as the query keeps it. */
  since: number;
  now: Date;
  onRetry: () => void;
}) {
  const { t, lang } = useI18n();
  const s = t.desk.states;
  const at = new Date(since);
  const when = sameDayClock(at, now) ?? formatMoment(at, lang, now);
  return (
    <div className="sv-alert">
      <p role="alert">
        <span className="sv-warn">{s.lost}</span> {s.shownAt(when, clockSuffix(when))}
      </p>
      <Retry onRetry={onRetry} />
    </div>
  );
}

/** No list yet: still on its way, or not to be had. `mine` is the section that says the most. */
export function NoList({
  failed,
  mine,
  onRetry,
}: {
  failed: boolean;
  mine: boolean;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const s = t.desk.states;
  if (!mine) return <p className="sv-nothing">{failed ? s.failedShort : s.loadingShort}</p>;
  if (!failed) {
    return (
      <p className="sv-nothing" role="status">
        {s.loading}
      </p>
    );
  }
  return (
    <div className="sv-alert">
      <p className="sv-stop" role="alert">
        {s.failed}
      </p>
      <Retry onRetry={onRetry} />
    </div>
  );
}
