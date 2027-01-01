import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useI18n } from "../../i18n/provider";
import { SvButton } from "../../ui/savak";

/** Per cent of the fitted picture (ADR-0028 §5); each has its class in approver.css. */
const STEPS = [100, 125, 150, 200, 250, 300, 400] as const;
/** How far the wheel turns for one step: a notch is always enough, a trackpad's events add up. */
const NOTCH = 30;
const LINE = 16;
/** A double tap goes to %200 (docs/DESIGN.md §10.6): two short touches, near each other in both. */
const TAPPED = STEPS.indexOf(200);
const TAP_MS = 300;
const TAP_PX = 10;
const PAIR_PX = 30;

type Point = { x: number; y: number };
/** A finger and when it came or left. */
type Mark = Point & { at: number };
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const pointOf = (touch: Touch): Point => ({ x: touch.clientX, y: touch.clientY });
const nearest = (percent: number) =>
  STEPS.reduce(
    (best, step, i) =>
      Math.abs(step - percent) < Math.abs((STEPS[best] ?? 0) - percent) ? i : best,
    0,
  );

/**
 * The picture with its tools. On the phone two fingers and a double tap enlarge it too, and until the
 * file has come only one sentence stands in its place (AC28.4). `onFail` is given a way to ask, once
 * it takes the picture away, whether the focus is on what goes with it.
 */
export function Zoomed({
  href,
  name,
  phone,
  onFail,
}: {
  href: string;
  name: string;
  phone: boolean;
  onFail: (focused: () => boolean) => void;
}) {
  const { t } = useI18n();
  const z = t.approval.invoice.zoom;
  const [came, setCame] = useState(false);
  const [step, setStep] = useState(0);
  // The same number for the listeners that are not React's own.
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

  /** Which place of the picture is under `point`, in parts of its box: the same at every step. */
  const placeAt = useCallback(({ x, y }: Point): Point => {
    const box = image.current?.getBoundingClientRect();
    // Until the file comes the picture has no height, and no place to keep.
    if (!box?.height) return { x: box ? (x - box.left) / box.width : 0, y: 0 };
    return { x: (x - box.left) / box.width, y: (y - box.top) / box.height };
  }, []);

  /** Shows a step with `place` under `point`, as far as the window scrolls. */
  const put = useCallback(
    (next: number, place: Point, point: Point) => {
      const [box, img] = [frame.current, image.current];
      if (!box || !img) return;
      if (next !== now.current) show(next);
      const drawn = img.getBoundingClientRect();
      box.scrollLeft += drawn.left + place.x * drawn.width - point.x;
      if (drawn.height > 0) box.scrollTop += drawn.top + place.y * drawn.height - point.y;
    },
    [show],
  );

  /** One step; the place of the picture under `point` stays there. */
  const zoom = useCallback(
    (by: 1 | -1, point?: Point) => {
      const [view, next] = [frame.current?.getBoundingClientRect(), now.current + by];
      if (!view || next < 0 || next >= STEPS.length) return;
      const at = point ?? { x: view.left + view.width / 2, y: view.top + view.height / 2 };
      put(next, placeAt(at), at);
    },
    [placeAt, put],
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

  // The same for the fingers. One finger is the browser's: it scrolls, and here it can only tap.
  useEffect(() => {
    const box = frame.current;
    if (!phone || !box) return;
    let pair: { far: number; percent: number; place: Point } | null = null;
    let touched: Mark | null = null;
    let tapped: Mark | null = null;
    const two = (event: TouchEvent) => {
      const [a, b] = Array.from(event.touches, pointOf);
      if (!a || !b || event.touches.length !== 2) return null;
      // The page does not scroll or grow with them. Once the browser scrolls it cannot be stopped.
      if (event.cancelable) event.preventDefault();
      return { far: Math.max(1, apart(a, b)), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    };
    const onStart = (event: TouchEvent) => {
      const [first] = event.touches;
      const fingers = two(event);
      const percent = STEPS[now.current] ?? STEPS[0];
      pair = fingers && { far: fingers.far, percent, place: placeAt(fingers.middle) };
      const alone = first && event.touches.length === 1;
      touched = alone ? { ...pointOf(first), at: event.timeStamp } : null;
    };
    const onMove = (event: TouchEvent) => {
      const [first] = event.touches;
      if (touched && first && apart(touched, pointOf(first)) > TAP_PX) touched = null;
      const fingers = pair && two(event);
      if (pair && fingers)
        put(nearest((pair.percent * fingers.far) / pair.far), pair.place, fingers.middle);
    };
    const onEnd = (event: TouchEvent) => {
      pair = null;
      const tap = touched && event.timeStamp - touched.at < TAP_MS ? touched : null;
      const second = tap && tapped && tap.at - tapped.at < TAP_MS && apart(tap, tapped) < PAIR_PX;
      touched = null;
      tapped = tap && !second ? { ...tap, at: event.timeStamp } : null;
      if (!tap || !second) return;
      if (event.cancelable) event.preventDefault();
      put(now.current === 0 ? TAPPED : 0, placeAt(tap), tap);
    };
    const onCancel = () => {
      pair = null;
      touched = null;
      tapped = null;
    };
    box.addEventListener("touchstart", onStart, { passive: false });
    box.addEventListener("touchmove", onMove, { passive: false });
    box.addEventListener("touchend", onEnd, { passive: false });
    box.addEventListener("touchcancel", onCancel);
    return () => {
      box.removeEventListener("touchstart", onStart);
      box.removeEventListener("touchmove", onMove);
      box.removeEventListener("touchend", onEnd);
      box.removeEventListener("touchcancel", onCancel);
    };
  }, [phone, placeAt, put]);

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
  const waiting = phone && !came;
  return (
    <>
      {waiting ? (
        <p className="sv-ap-coming sv-soft" role="status">
          {t.approval.loading}
        </p>
      ) : (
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
      )}
      <section
        ref={frame}
        className="sv-ap-frame sv-ap-frame--picture"
        hidden={waiting}
        aria-label={phone ? z.phoneWindow : z.window}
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
          onLoad={() => setCame(true)}
          onError={() =>
            onFail(() => {
              const at = document.activeElement;
              return [frame.current, tools.current].some((part) => part?.contains(at));
            })
          }
        />
      </section>
    </>
  );
}
