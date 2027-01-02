import { useEffect, useRef } from "react";
import { focusAfterRetry } from "./desk-states";

type Query = {
  data: unknown;
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  isFetching: boolean;
  refetch: () => unknown;
};

/**
 * "Yeniden dene" when there is no list yet: the button leaves while the answer is on its way, so
 * the focus waits on the section's heading and moves to a button once the answer is drawn.
 */
export function useRetryFocus(query: Query): () => void {
  const asked = useRef<number | null>(null);
  const answered = query.dataUpdatedAt + query.errorUpdatedAt;
  useEffect(() => {
    if (asked.current === null || query.isFetching || asked.current === answered) return;
    asked.current = null;
    const at = document.activeElement;
    // The operator who has gone elsewhere stays there.
    if (at === document.body || at?.matches(".sv-sec-head h2, .sv-retry")) focusAfterRetry();
  });
  return () => {
    if (query.data === undefined) asked.current = answered;
    void query.refetch();
  };
}
