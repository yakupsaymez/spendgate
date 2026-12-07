/**
 * FLIP for one element that moved (a saved document changing group, DESIGN §7.8): play the move
 * from its old box with Element.animate(), which leaves no inline style behind.
 */
export function flipFrom(el: Element, first: DOMRect): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const last = el.getBoundingClientRect();
  const dy = first.top - last.top;
  if (Math.abs(dy) < 1) return;
  const duration = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--t-flip"),
  );
  el.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
    duration: Number.isFinite(duration) ? duration : 160,
    easing: "ease-out",
  });
}
