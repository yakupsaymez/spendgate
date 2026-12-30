import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useI18n } from "../../i18n/provider";
import { SvButton } from "../../ui/savak";

/** Per cent of the fitted picture (ADR-0028 §5); each has its class in approver.css. */
const STEPS = [100, 125, 150, 200, 250, 300, 400] as const;
/** How far the wheel turns for one step: a notch is always enough, a trackpad's events add up. */
const NOTCH = 30;
const LINE = 16;

export function Zoomed({
  href,
  name,
  onFail,
}: {
  href: string;
  name: string;
  onFail: (focused: boolean) => void;
}) {
  const { t } = useI18n();
  const z = t.approval.invoice.zoom;
  const [step, setStep] = useState(0);
  // The same number for the wheel's listener, which is added once.
  const now = useRef(0);
  const tools = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const image = useRef<HTMLImageElement>(null);
  // The mouse that drags and where it was last. Never a finger: the browser scrolls for that.
  const held = useRef<{ id: number; x: number; y: number } | null>(null);

  const show = useCallback((next: number) => {
    now.current = next;
    // Drawn at once: what follows measures the new size, and so does a second event of this frame.
    flushSync(() => setStep(next));
  }, []);

  /** One step; the place of the picture under `point` stays there as far as the window scrolls. */
  const zoom = useCallback(
    (by: 1 | -1, point?: { x: number; y: number }) => {
      const [box, img, next] = [frame.current, image.current, now.current + by];
      if (!box || !img || next < 0 || next >= STEPS.length) return;
      const view = box.getBoundingClientRect();
      const x = point?.x ?? view.left + view.width / 2;
      const y = point?.y ?? view.top + view.height / 2;
      const old = img.getBoundingClientRect();
      show(next);
      const drawn = img.getBoundingClientRect();
      box.scrollLeft += drawn.left + ((x - old.left) / old.width) * drawn.width - x;
      // Until the file comes the picture has no height, and no place to keep.
      if (old.height > 0)
        box.scrollTop += drawn.top + ((y - old.top) / old.height) * drawn.height - y;
    },
    [show],
  );

  const fit = () => {
    if (step === 0) return;
    show(0);
    frame.current?.scrollTo(0, 0);
  };

  // React listens to the wheel passively, and a passive listener cannot stop the browser's own zoom.
  useEffect(() => {
    const box = frame.current;
    let turned = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const far = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1);
      const delta = Math.max(-NOTCH, Math.min(NOTCH, far));
      turned = turned * delta < 0 ? delta : turned + delta;
      if (Math.abs(turned) < NOTCH) return;
      zoom(turned < 0 ? 1 : -1, { x: event.clientX, y: event.clientY });
      turned = 0;
    };
    box?.addEventListener("wheel", onWheel, { passive: false });
    return () => box?.removeEventListener("wheel", onWheel);
  }, [zoom]);

  const onHold = (event: PointerEvent<HTMLImageElement>) => {
    if (step === 0 || event.button !== 0 || event.pointerType !== "mouse") return;
    // Until the button is let go, also outside the window.
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onDrag = (event: PointerEvent<HTMLImageElement>) => {
    const last = held.current;
    // The browser captures a finger by itself, so the capture alone does not say that `onHold` began.
    if (last?.id !== event.pointerId || !event.currentTarget.hasPointerCapture(last.id)) return;
    frame.current?.scrollBy(last.x - event.clientX, last.y - event.clientY);
    held.current = { id: last.id, x: event.clientX, y: event.clientY };
  };

  const least = step === 0;
  return (
    <>
      <div ref={tools} className="sv-ap-zoom">
        <SvButton
          size="tool"
          tone="light"
          aria-label={z.out}
          aria-disabled={least}
          onClick={() => zoom(-1)}
        >
          −
        </SvButton>
        <span aria-live="polite">{z.level(STEPS[step] ?? STEPS[0])}</span>
        <SvButton
          size="tool"
          tone="light"
          aria-label={z.in}
          aria-disabled={step === STEPS.length - 1}
          onClick={() => zoom(1)}
        >
          +
        </SvButton>
        <SvButton size="tool" tone="light" aria-disabled={least} onClick={fit}>
          {z.fit}
        </SvButton>
      </div>
      <section
        ref={frame}
        className="sv-ap-frame sv-ap-frame--picture"
        aria-label={z.window}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable.
        tabIndex={0}
      >
        <img
          ref={image}
          className={`sv-ap-at-${STEPS[step]}`}
          src={href}
          alt={t.documents.preview.imageAlt(name)}
          draggable={false}
          onPointerDown={onHold}
          onPointerMove={onDrag}
          onError={() => {
            const at = document.activeElement;
            onFail(at === frame.current || tools.current?.contains(at) === true);
          }}
        />
      </section>
    </>
  );
}
