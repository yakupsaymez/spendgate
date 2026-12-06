import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hc, type InferResponseType } from "hono/client";
import { type FormEvent, useEffect, useState } from "react";
import type { DocumentFields } from "../contracts/documents";
import { canCorrect, canDiscard } from "../domain/document";
import type { AppType } from "../server/app";

const api = hc<AppType>("/");
const LIST_KEY = ["documents"] as const;
const detailKey = (id: string) => ["documents", id] as const;
type Detail = InferResponseType<(typeof api.documents)[":id"]["$get"], 200>;

/** Integer kuruş → "1.234,56 TL" using string operations only (no float money math). */
function formatMinor(minor: number | null): string {
  if (minor === null) return "—";
  const digits = String(Math.abs(minor)).padStart(3, "0");
  const lira = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${minor < 0 ? "-" : ""}${lira},${digits.slice(-2)} TL`;
}

const statusLabel = (status: string, reason: string | null) =>
  reason && status === "QUARANTINED" ? `${status} (${reason})` : status;

// The selected document lives in the URL hash so it survives a full reload (F5).
const readHashId = () => new URLSearchParams(window.location.hash.slice(1)).get("doc");

function useSelectedId(): [string | null, (id: string) => void] {
  const [id, setId] = useState(readHashId);
  useEffect(() => {
    const onHash = () => setId(readHashId());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return [id, (next) => (window.location.hash = `doc=${next}`)];
}

function useDepartments() {
  return useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const res = await api.departments.$get();
      if (!res.ok) throw new Error(`GET /departments failed: ${res.status}`);
      return res.json();
    },
  });
}

function UploadForm({ onUploaded }: { onUploaded: (id: string) => void }) {
  const qc = useQueryClient();
  const departments = useDepartments();
  const [departmentId, setDepartmentId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const selectedDept = departmentId || departments.data?.[0]?.id || "";

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Dosya seçin");
      const res = await api.documents.$post({ form: { departmentId: selectedDept, file } });
      if (res.status !== 201) throw new Error(`Yükleme başarısız (${res.status})`);
      return (await res.json()) as Detail;
    },
    onSuccess: (doc) => {
      qc.setQueryData(detailKey(doc.id), doc);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
      onUploaded(doc.id);
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    upload.mutate();
  };

  return (
    <form onSubmit={onSubmit}>
      <h2>Fatura yükle</h2>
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
        Fatura dosyası
        <input type="file" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <button type="submit" disabled={upload.isPending || !selectedDept}>
        Yükle
      </button>
      {upload.isError && <p role="alert">{upload.error.message}</p>}
    </form>
  );
}

function DocumentList({ onOpen }: { onOpen: (id: string) => void }) {
  const list = useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const res = await api.documents.$get();
      if (!res.ok) throw new Error(`GET /documents failed: ${res.status}`);
      return res.json();
    },
  });
  if (!list.data) return <p>Belgeler yükleniyor…</p>;
  return (
    <table>
      <caption>Belgeler</caption>
      <thead>
        <tr>
          <th>Dosya</th>
          <th>Durum</th>
          <th>Net</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {list.data.map((d) => (
          <tr key={d.id}>
            <td>{d.fileName}</td>
            <td>{statusLabel(d.status, d.quarantineReason)}</td>
            <td>{formatMinor(d.netMinor)}</td>
            <td>
              <button type="button" onClick={() => onOpen(d.id)}>
                Aç
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function IntField(props: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label>
      {props.label}
      <input
        type="number"
        step={1}
        min={0}
        value={props.value}
        onChange={(e) => props.onChange(Number.parseInt(e.target.value || "0", 10))}
      />
    </label>
  );
}

type LineKey =
  | "quantityMilli"
  | "unitPriceMinor"
  | "discountMinor"
  | "vatRate"
  | "netMinor"
  | "vatMinor";
const LINE_FIELDS: [LineKey, string][] = [
  ["quantityMilli", "Miktar (binde)"],
  ["unitPriceMinor", "Birim fiyat (kuruş)"],
  ["discountMinor", "İskonto (kuruş)"],
  ["vatRate", "KDV oranı (%)"],
  ["netMinor", "Net (kuruş)"],
  ["vatMinor", "KDV (kuruş)"],
];
type HeaderKey = "netMinor" | "vatMinor" | "grossMinor";
const HEADER_FIELDS: [HeaderKey, string][] = [
  ["netMinor", "Başlık net (kuruş)"],
  ["vatMinor", "Başlık KDV (kuruş)"],
  ["grossMinor", "Başlık brüt (kuruş)"],
];

function CorrectionForm({ doc }: { doc: Detail & { fields: DocumentFields } }) {
  const qc = useQueryClient();
  const [fields, setFields] = useState<DocumentFields>(doc.fields);
  const departments = useDepartments();
  const correct = useMutation({
    mutationFn: async () => {
      const res = await api.documents[":id"].correct.$post({ param: { id: doc.id }, json: fields });
      if (res.status !== 200) throw new Error(`Düzeltme reddedildi (${res.status})`);
      return (await res.json()) as Detail;
    },
    onSuccess: (next) => {
      qc.setQueryData(detailKey(doc.id), next);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
  const setLine = (i: number, key: LineKey, value: number) =>
    setFields((f) => ({
      ...f,
      lines: f.lines.map((l, j) => (j === i ? { ...l, [key]: value } : l)),
    }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    correct.mutate();
  };

  return (
    <form onSubmit={onSubmit}>
      <h3>Karantina düzeltmesi</h3>
      <label>
        Departman
        <select
          value={fields.departmentId}
          onChange={(e) => setFields({ ...fields, departmentId: e.target.value })}
        >
          {departments.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        VKN/TCKN
        <input
          value={fields.supplierTaxId}
          onChange={(e) => setFields({ ...fields, supplierTaxId: e.target.value })}
        />
      </label>
      <label>
        Fatura no
        <input
          value={fields.invoiceNo}
          onChange={(e) => setFields({ ...fields, invoiceNo: e.target.value })}
        />
      </label>
      <label>
        Fatura tarihi
        <input
          type="date"
          value={fields.invoiceDate}
          onChange={(e) => setFields({ ...fields, invoiceDate: e.target.value })}
        />
      </label>
      {HEADER_FIELDS.map(([key, label]) => (
        <IntField
          key={key}
          label={label}
          value={fields[key]}
          onChange={(v) => setFields({ ...fields, [key]: v })}
        />
      ))}
      {fields.lines.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: invoice lines are positional and never reordered.
        <fieldset key={i}>
          <legend>
            Satır {i + 1}: {l.description}
          </legend>
          {LINE_FIELDS.map(([key, label]) => (
            <IntField
              key={key}
              label={`Satır ${i + 1} — ${label}`}
              value={l[key]}
              onChange={(v) => setLine(i, key, v)}
            />
          ))}
        </fieldset>
      ))}
      <button type="submit" disabled={correct.isPending}>
        Düzelt ve doğrula
      </button>
      {correct.isError && <p role="alert">{correct.error.message}</p>}
    </form>
  );
}

function DocumentDetail({ id, isOperator }: { id: string; isOperator: boolean }) {
  const qc = useQueryClient();
  const detail = useQuery({
    queryKey: detailKey(id),
    queryFn: async () => {
      const res = await api.documents[":id"].$get({ param: { id } });
      if (res.status !== 200) throw new Error(`Belge bulunamadı (${res.status})`);
      return (await res.json()) as Detail;
    },
  });
  const discard = useMutation({
    mutationFn: async () => {
      const res = await api.documents[":id"].discard.$post({ param: { id } });
      if (res.status !== 200) throw new Error(`İptal reddedildi (${res.status})`);
      return (await res.json()) as Detail;
    },
    onSuccess: (next) => {
      qc.setQueryData(detailKey(id), next);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
    },
  });

  if (detail.isError) return <p role="alert">{detail.error.message}</p>;
  const doc = detail.data;
  if (!doc) return <p>Belge yükleniyor…</p>;
  const { fields } = doc;
  return (
    <section aria-label="Belge detayı">
      <h2>{doc.fileName}</h2>
      <p>Durum: {statusLabel(doc.status, doc.quarantineReason)}</p>
      {doc.manuallyCorrected && <p>Elle düzeltildi</p>}
      {fields && <p>Esas tutar (net): {formatMinor(fields.netMinor)}</p>}
      {isOperator && fields && canCorrect(doc) && (
        <CorrectionForm key={doc.audit.length} doc={{ ...doc, fields }} />
      )}
      {isOperator && canDiscard(doc) && (
        <button type="button" onClick={() => discard.mutate()} disabled={discard.isPending}>
          İptal et (DISCARD)
        </button>
      )}
      <h3>Denetim izi</h3>
      <ol>
        {doc.audit.map((a) => (
          <li key={a.id}>
            {a.event} {a.actorId ? "" : "(SYSTEM)"} {JSON.stringify(a.before)} →{" "}
            {JSON.stringify(a.after)}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function DocumentsPage({ role }: { role: "OPERATOR" | "FINANCE" }) {
  const [selectedId, select] = useSelectedId();
  const isOperator = role === "OPERATOR";
  return (
    <>
      {isOperator && <UploadForm onUploaded={select} />}
      {selectedId && <DocumentDetail id={selectedId} isOperator={isOperator} />}
      <DocumentList onOpen={select} />
    </>
  );
}
