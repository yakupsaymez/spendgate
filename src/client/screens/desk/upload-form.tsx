import { type DragEvent, type FormEvent, useRef, useState } from "react";
import { MAX_UPLOAD_BYTES, UPLOAD_MIMES } from "../../../contracts/documents";
import type { DocumentDetail } from "../../api";
import { ApiError, errorCodeOf } from "../../api-error";
import { selectableDepartments } from "../../format/department";
import { useI18n } from "../../i18n/provider";
import { useDepartments, useUpload } from "../../queries/documents";
import { hrefWith, navigate } from "../../route";
import { Button, Field } from "../../ui/controls";
import { ErrorNotice, ProblemNotice } from "../../ui/notice";

/** The upload popover's form; the new document is selected as soon as the gate answered. */
export function UploadForm({
  onUploaded,
  onLeave,
}: {
  onUploaded: (doc: DocumentDetail) => void;
  /** The operator opens the record already holding the file: the popover closes. */
  onLeave: (id: string) => void;
}) {
  const { t } = useI18n();
  const departments = useDepartments();
  const upload = useUpload();
  const [departmentId, setDepartmentId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [missingFile, setMissingFile] = useState(false);
  const [tooLarge, setTooLarge] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const u = t.documents.upload;
  // AC8.4: an archived department takes no new document.
  const open = selectableDepartments(departments.data);
  const selected = departmentId || open[0]?.id || "";

  const pick = (next: File | null) => {
    setFile(next);
    setMissingFile(false);
    setTooLarge(false);
  };
  const onDrop = (e: DragEvent<HTMLFieldSetElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) pick(dropped);
  };
  // 409: the live document holding this file; opening it opens its row, wherever it is.
  const holder =
    upload.error instanceof ApiError && upload.error.code === "DUPLICATE_FILE"
      ? upload.error.documentId
      : undefined;
  const existing = holder ? hrefWith({ doc: holder, open: null, p: null }) : null;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) {
      upload.reset();
      setMissingFile(true);
      return;
    }
    setMissingFile(false);
    // The server decides (413); this only spares sending a file that can never pass.
    if (file.size > MAX_UPLOAD_BYTES) {
      upload.reset();
      setTooLarge(true);
      return;
    }
    const sent = file;
    upload.mutate(
      { departmentId: selected, file: sent },
      {
        onSuccess: (doc) => {
          // A file picked while this upload was in flight is the operator's next one: keep it.
          if (input.current?.files?.[0] === sent) input.current.value = "";
          setFile((current) => (current === sent ? null : current));
          onUploaded(doc);
        },
      },
    );
  };

  return (
    <form id="up-pop" onSubmit={onSubmit} aria-labelledby="upload-title">
      <h2 id="upload-title" className="pop-title">
        {u.title}
      </h2>
      <Field label={u.department}>
        {(p) => (
          <select {...p} value={selected} onChange={(e) => setDepartmentId(e.target.value)}>
            {open.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {/* The native picker speaks the browser's language; this one speaks the app's. */}
      <div className="field">
        <span className="field-label" id="upload-file-label">
          {u.file}
        </span>
        {/* Dropping is a pointer shortcut; the labelled picker stays the keyboard path. */}
        <fieldset
          className="file-drop"
          data-drag={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <div className="file-pick">
            <input
              ref={input}
              id="upload-file"
              className="visually-hidden"
              type="file"
              // ".xml": pickers that know the file only as text/xml still offer it (ADR-0010 §2).
              accept={[...UPLOAD_MIMES, ".xml"].join(",")}
              aria-labelledby="upload-file-label"
              aria-describedby="upload-file-name upload-file-hint"
              onChange={(e) => pick(e.target.files?.[0] ?? null)}
            />
            <label htmlFor="upload-file" className="btn btn--sm">
              {t.common.actions.choose.label}
            </label>
            <span id="upload-file-name" className={file ? "file-name" : "file-name mute"}>
              {file?.name ?? u.noFile}
            </span>
          </div>
          <span className="mute">{u.drop}</span>
        </fieldset>
        <span className="field-hint" id="upload-file-hint">
          {u.hint}
        </span>
      </div>
      <Button type="submit" variant="primary" disabled={upload.isPending || !selected}>
        {t.common.actions.upload.label}
      </Button>
      {missingFile && <ProblemNotice problem={u.pickFile} />}
      {tooLarge && <ErrorNotice code="FILE_TOO_LARGE" />}
      {upload.isError && <ErrorNotice code={errorCodeOf(upload.error)} />}
      {holder && existing && (
        <a
          href={existing}
          onClick={(e) => {
            e.preventDefault();
            onLeave(holder);
            navigate(existing);
          }}
        >
          {u.openExisting}
        </a>
      )}
    </form>
  );
}
