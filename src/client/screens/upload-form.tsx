import { type FormEvent, useRef, useState } from "react";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useDepartments, useUpload } from "../queries/documents";
import { Button, Field } from "../ui/controls";
import { Stack } from "../ui/layout";
import { DoneNotice, ErrorNotice, ProblemNotice } from "../ui/notice";

export function UploadForm({ onUploaded }: { onUploaded: (id: string) => void }) {
  const { t } = useI18n();
  const departments = useDepartments();
  const upload = useUpload();
  const [departmentId, setDepartmentId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [missingFile, setMissingFile] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const u = t.documents.upload;
  const selected = departmentId || departments.data?.[0]?.id || "";

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) {
      upload.reset();
      setMissingFile(true);
      return;
    }
    setMissingFile(false);
    const sent = file;
    upload.mutate(
      { departmentId: selected, file: sent },
      {
        onSuccess: (doc) => {
          // A file picked while this upload was in flight is the operator's next one: keep it.
          if (input.current?.files?.[0] === sent) input.current.value = "";
          setFile((current) => (current === sent ? null : current));
          onUploaded(doc.id);
        },
      },
    );
  };

  return (
    <form onSubmit={onSubmit} className="upload" aria-labelledby="upload-title">
      <Stack gap={3}>
        <h2 id="upload-title" className="upload-title">
          {u.title}
        </h2>
        <div className="upload-row">
          <Field label={t.documents.upload.department}>
            {(p) => (
              <select
                {...p}
                className="input"
                value={selected}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                {departments.data?.map((d) => (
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
            <div className="file-pick">
              <input
                ref={input}
                id="upload-file"
                className="file-input visually-hidden"
                type="file"
                aria-labelledby="upload-file-label"
                aria-describedby="upload-file-name upload-file-hint"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setMissingFile(false);
                }}
              />
              <label htmlFor="upload-file" className="btn btn--quiet file-button">
                {u.choose}
              </label>
              <span id="upload-file-name" className={file ? "file-name" : "file-name muted"}>
                {file?.name ?? u.noFile}
              </span>
            </div>
            <span className="field-hint" id="upload-file-hint">
              {u.hint}
            </span>
          </div>
          <div>
            <Button type="submit" variant="primary" disabled={upload.isPending || !selected}>
              {t.common.actions.upload.label}
            </Button>
          </div>
        </div>
        {missingFile && <ProblemNotice problem={t.documents.upload.pickFile} />}
        {upload.isError && <ErrorNotice code={errorCodeOf(upload.error)} />}
        {upload.isSuccess && <DoneNotice>{t.common.actions.upload.done}</DoneNotice>}
      </Stack>
    </form>
  );
}
