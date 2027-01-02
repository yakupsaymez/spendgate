import { useEffect, useRef } from "react";
import { CLOSED_STATUSES, type DeskRow } from "../../../contracts/desk";
import type { DocumentStatus } from "../../../contracts/documents";
import { ApiError } from "../../api-error";
import { useDepartments, useDocument } from "../../queries/documents";
import { rowOfDocument } from "./row-of-document";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Desk = {
  data: readonly DeskRow[] | undefined;
  isFetching: boolean;
  refetch: () => unknown;
};

/**
 * What the address asks for (ADR-0026 §2): `?doc` is the open row; with `open=1`, or when the
 * document is not among the rows the list shows, it is the full screen, read by id if need be.
 */
export function useOpenDoc(url: URLSearchParams, desk: Desk, listed: readonly DeskRow[]) {
  const id = url.get("doc");
  const linked = desk.data?.find((r) => r.id === id) ?? null;
  // A document just uploaded is not in the list until the desk refetched: wait once, then decide.
  const settled = useRef<string | null>(null);
  if (id && !desk.isFetching) settled.current = id;
  const waiting = id !== null && !linked && desk.isFetching && settled.current !== id;
  const full =
    id !== null &&
    desk.data !== undefined &&
    !waiting &&
    (url.get("open") === "1" || !listed.some((r) => r.id === id));
  const valid = id !== null && UUID.test(id);
  const detail = useDocument(id ?? "", { enabled: full && valid });
  // Only a document read by id needs them: its response names no department.
  const departments = useDepartments({ enabled: full && !linked });

  // Read by id and still open work: the list is old, so it is asked for once more.
  const asked = useRef<string | null>(null);
  const status: DocumentStatus | undefined = detail.data?.status;
  const { refetch } = desk;
  useEffect(() => {
    if (!full || linked || !status || asked.current === id) return;
    if ((CLOSED_STATUSES as readonly DocumentStatus[]).includes(status)) return;
    asked.current = id;
    refetch();
  }, [full, linked, status, id, refetch]);

  const row =
    linked ??
    (detail.data && departments.data ? rowOfDocument(detail.data, departments.data) : null);
  const missing = !valid || (detail.error instanceof ApiError && detail.error.status === 404);
  return { id, linked, full, detail, row, missing, departmentsFailed: departments.isError };
}
