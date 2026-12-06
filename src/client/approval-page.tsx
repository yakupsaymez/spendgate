import { useMutation, useQuery } from "@tanstack/react-query";
import { hc, type InferResponseType } from "hono/client";
import type { AppType } from "../server/app";
import { formatMinor } from "./money";
import { formatIstanbul } from "./time";

const api = hc<AppType>("/");
type View = InferResponseType<(typeof api.approvals)[":token"]["$get"], 200>;

const GONE_TEXT = "Bu link artık geçerli değil (kullanılmış veya süresi dolmuş).";

/** "{field, value}" audit payloads of FIELD_CORRECTED rows. */
const fieldOf = (v: unknown) => (v as { field?: string; value?: unknown } | null) ?? {};

/**
 * APPROVER page: no account, no session. The single-use token in the URL is the only credential
 * (A1); the approver sees the amount, the manual-correction flag and its history (Q2).
 */
export function ApprovalPage({ token }: { token: string }) {
  const view = useQuery({
    queryKey: ["approval", token],
    queryFn: async (): Promise<View | "GONE" | "NOT_FOUND"> => {
      const res = await api.approvals[":token"].$get({ param: { token } });
      if (res.status === 200) return (await res.json()) as View;
      if (res.status === 410) return "GONE";
      return "NOT_FOUND";
    },
  });
  const decide = useMutation({
    mutationFn: async (decision: "approve" | "reject") => {
      const res = await api.approvals[":token"][decision].$post({ param: { token } });
      if (res.status === 410) throw new Error(GONE_TEXT);
      if (res.status !== 200) throw new Error(`Karar kaydedilemedi (${res.status})`);
      return (await res.json()).status;
    },
  });

  if (view.isPending) return <p>Yükleniyor…</p>;
  if (view.isError) return <p role="alert">{view.error.message}</p>;
  if (view.data === "GONE") return <p role="alert">{GONE_TEXT}</p>;
  if (view.data === "NOT_FOUND") return <p role="alert">Onay linki bulunamadı.</p>;
  const doc = view.data;
  return (
    <main aria-label="Fatura onayı">
      <h1>Fatura onayı</h1>
      <p>
        {doc.departmentName} · {doc.fileName}
      </p>
      <p>
        VKN/TCKN {doc.supplierTaxId} · Fatura no {doc.invoiceNo} · Tarih {doc.invoiceDate}
      </p>
      <p>Net tutar: {formatMinor(doc.netMinor)}</p>
      <p>
        KDV: {formatMinor(doc.vatMinor)} · Brüt: {formatMinor(doc.grossMinor)}
      </p>
      <p>Son geçerlilik: {formatIstanbul(doc.expiresAt)} (İstanbul)</p>
      {doc.manuallyCorrected && <p>Elle düzeltildi</p>}
      {doc.corrections.length > 0 && (
        <table aria-label="Düzeltme geçmişi">
          <thead>
            <tr>
              <th>Alan</th>
              <th>Eski</th>
              <th>Yeni</th>
            </tr>
          </thead>
          <tbody>
            {doc.corrections.map((c) => (
              <tr key={c.id}>
                <td>{fieldOf(c.before).field}</td>
                <td>{JSON.stringify(fieldOf(c.before).value)}</td>
                <td>{JSON.stringify(fieldOf(c.after).value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {decide.isSuccess ? (
        <p>Karar kaydedildi: {decide.data}</p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => decide.mutate("approve")}
            disabled={decide.isPending}
          >
            Onayla
          </button>
          <button type="button" onClick={() => decide.mutate("reject")} disabled={decide.isPending}>
            Reddet
          </button>
        </>
      )}
      {decide.isError && <p role="alert">{decide.error.message}</p>}
    </main>
  );
}
