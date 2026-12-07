import { useCallback, useSyncExternalStore } from "react";

/** A1: the APPROVER opens `/approve/<token>`; the token in the path is the only credential. */
export function approvalTokenFromPath(pathname: string): string | null {
  return /^\/approve\/([A-Za-z0-9_-]+)$/.exec(pathname)?.[1] ?? null;
}

/**
 * Screen state lives in the query string (`?doc ?tab ?p ?env`) so F5, the back button and a
 * Cmd-click into a new tab all land on the same view. No router: history.pushState plus an event.
 */
type Params = Record<string, string | null>;
const CHANGE = "sg:url";

const subscribe = (notify: () => void) => {
  window.addEventListener("popstate", notify);
  window.addEventListener(CHANGE, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(CHANGE, notify);
  };
};
const snapshot = () => window.location.search;

/** `?doc=…` for a patch of the current params; null removes a key. */
export function hrefWith(patch: Params): string {
  const q = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  return `${window.location.pathname}${s ? `?${s}` : ""}`;
}

/** SPA navigation: moves the URL without a reload and notifies every `useUrlState` reader. */
export function navigate(href: string, replace = false): void {
  if (href === `${window.location.pathname}${window.location.search}`) return;
  window.history[replace ? "replaceState" : "pushState"](null, "", href);
  window.dispatchEvent(new Event(CHANGE));
}

export function useUrlState(): [URLSearchParams, (patch: Params, replace?: boolean) => void] {
  const search = useSyncExternalStore(subscribe, snapshot);
  const set = useCallback(
    (patch: Params, replace = false) => navigate(hrefWith(patch), replace),
    [],
  );
  return [new URLSearchParams(search), set];
}
