import { useCallback, useEffect, useState } from "react";

/** A1: the APPROVER opens `/approve/<token>`; the token in the path is the only credential. */
export function approvalTokenFromPath(pathname: string): string | null {
  return /^\/approve\/([A-Za-z0-9_-]+)$/.exec(pathname)?.[1] ?? null;
}

// The open document lives in the URL hash so it survives F5.
const readDoc = () => new URLSearchParams(window.location.hash.slice(1)).get("doc");

export function useOpenDocument(): [string | null, (id: string | null) => void] {
  const [id, setId] = useState(readDoc);
  useEffect(() => {
    const onHash = () => setId(readDoc());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const open = useCallback((next: string | null) => {
    window.location.hash = next ? `doc=${next}` : "";
  }, []);
  return [id, open];
}
