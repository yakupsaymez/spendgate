import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hc } from "hono/client";
import { type FormEvent, useState } from "react";
import { canReverse, canSubmit } from "../domain/budget";
import type { AppType } from "../server/app";
import { formatMinor, parseTl } from "./money";

const api = hc<AppType>("/");
type DocStatus = Parameters<typeof canSubmit>[0]["status"];
const ENVELOPES_KEY = ["envelopes"] as const;

const ERROR_TEXT: Record<string, string> = {
  INSUFFICIENT_BUDGET: "Bütçe yetersiz",
  ENVELOPE_NOT_FOUND: "Bu ay için zarf yok",
  LIMIT_BELOW_COMMITTED: "Limit kullanılmış tutarın altına inemez",
  INVALID_TRANSITION: "Bu durumda işlem yapılamaz",
  REASON_REQUIRED: "Gerekçe zorunlu",
};

const errorText = async (res: Response, fallback: string) => {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return ERROR_TEXT[body?.error ?? ""] ?? `${fallback} (${res.status})`;
};

function useEnvelopes() {
  return useQuery({
    queryKey: ENVELOPES_KEY,
    queryFn: async () => {
      const res = await api.envelopes.$get();
      if (!res.ok) throw new Error(`Zarflar alınamadı (${res.status})`);
      return res.json();
    },
  });
}

function EnvelopeForm() {
  const qc = useQueryClient();
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: async () => (await api.departments.$get()).json(),
  });
  const [departmentId, setDepartmentId] = useState("");
  const [period, setPeriod] = useState("");
  const [limit, setLimit] = useState("");
  const selectedDept = departmentId || departments.data?.[0]?.id || "";
  const save = useMutation({
    mutationFn: async () => {
      const limitMinor = parseTl(limit);
      if (limitMinor === null) throw new Error("Limit TL biçiminde olmalı (ör. 10.000,00)");
      const res = await api.envelopes.$put({
        json: { departmentId: selectedDept, period, limitMinor },
      });
      if (!res.ok) throw new Error(await errorText(res, "Limit kaydedilemedi"));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ENVELOPES_KEY }),
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form onSubmit={onSubmit}>
      <label>
        Departman
        <select value={selectedDept} onChange={(e) => setDepartmentId(e.target.value)}>
          {departments.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Dönem
        <input
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          placeholder="YYYY-MM"
          required
        />
      </label>
      <label>
        Limit (TL)
        <input value={limit} onChange={(e) => setLimit(e.target.value)} required />
      </label>
      <button type="submit" disabled={save.isPending}>
        Limiti kaydet
      </button>
      {save.isError && <p role="alert">{save.error.message}</p>}
    </form>
  );
}

/** FINANCE: monthly envelope limits and their live balance (E1, E2, E5). */
export function EnvelopePanel() {
  const envelopes = useEnvelopes();
  return (
    <section aria-label="Bütçe zarfları">
      <h2>Bütçe zarfları</h2>
      <EnvelopeForm />
      {envelopes.isError && <p role="alert">{envelopes.error.message}</p>}
      <table>
        <thead>
          <tr>
            <th>Departman</th>
            <th>Dönem</th>
            <th>Limit</th>
            <th>Rezerve</th>
            <th>Defter</th>
            <th>Kullanılabilir</th>
          </tr>
        </thead>
        <tbody>
          {envelopes.data?.map((e) => (
            <tr key={e.id}>
              <td>{e.departmentName}</td>
              <td>{e.period}</td>
              <td>{formatMinor(e.limitMinor)}</td>
              <td>{formatMinor(e.reservedMinor)}</td>
              <td>{formatMinor(e.ledgerMinor)}</td>
              <td>{formatMinor(e.availableMinor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * OPERATOR: SUBMIT (rows 9 and 15). The approval link exists only in the submit response (A2), so it is kept
 * in component state while the document moves on to RESERVED.
 */
export function SubmitPanel({ id, status }: { id: string; status: DocStatus }) {
  const qc = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const submit = useMutation({
    mutationFn: async () => {
      const res = await api.documents[":id"].submit.$post({ param: { id } });
      if (res.status !== 200) throw new Error(await errorText(res, "Sunma reddedildi"));
      return (await res.json()).approvalLink;
    },
    onSuccess: (approvalLink) => {
      setLink(`${window.location.origin}${approvalLink}`);
      void qc.invalidateQueries({ queryKey: ["documents"] });
      void qc.invalidateQueries({ queryKey: ENVELOPES_KEY });
    },
  });
  const submittable = canSubmit({ status });
  if (!link && !submittable) return null;
  return (
    <div>
      {submittable && (
        <button type="button" onClick={() => submit.mutate()} disabled={submit.isPending}>
          Onaya sun
        </button>
      )}
      {submit.isError && <p role="alert">{submit.error.message}</p>}
      {link && (
        <p>
          Onay linki (yalnız bir kez gösterilir): <output aria-label="Onay linki">{link}</output>
        </p>
      )}
    </div>
  );
}

/** FINANCE: REVERSE a POSTED document with a mandatory reason (row 17, L4). */
export function ReversePanel({ id, status }: { id: string; status: DocStatus }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const reverse = useMutation({
    mutationFn: async () => {
      const res = await api.documents[":id"].reverse.$post({ param: { id }, json: { reason } });
      if (res.status !== 200) throw new Error(await errorText(res, "Ters kayıt reddedildi"));
    },
    onSuccess: () => {
      setReason("");
      // The document, the list and the refunded envelope balance all change (E2).
      void qc.invalidateQueries({ queryKey: ["documents"] });
      void qc.invalidateQueries({ queryKey: ENVELOPES_KEY });
    },
  });
  if (!canReverse({ status })) return null;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    reverse.mutate();
  };
  return (
    <form onSubmit={onSubmit} aria-label="Ters kayıt">
      <label>
        Gerekçe
        <input value={reason} onChange={(e) => setReason(e.target.value)} required />
      </label>
      <button type="submit" disabled={reverse.isPending || reason.trim() === ""}>
        Ters kayıt (REVERSE)
      </button>
      {reverse.isError && <p role="alert">{reverse.error.message}</p>}
    </form>
  );
}
