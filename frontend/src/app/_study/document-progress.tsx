import type { Doc, ProgressStage } from "./types";

const stageLabels: Record<ProgressStage, string> = {
  queued: "Waiting for the worker",
  retrying: "Waiting to retry",
  processing: "Processing PDF",
  extracting: "Reading PDF",
  classifying: "Detecting document type",
  generating: "Generating questions",
  needs_confirmation: "Confirm document type",
  ready: "Quiz ready",
  failed: "Processing failed",
};

export function progressLabel(document: Doc) {
  return stageLabels[document.progress?.stage ?? document.status];
}

export function ProgressDetails({ document }: { document: Doc }) {
  const elapsed = document.progress?.elapsed_seconds;
  if (document.page_count === 0 && elapsed == null) return null;
  return (
    <p className="progress-details">
      {document.page_count > 0 && (
        <span>{document.page_count} {document.page_count === 1 ? "page" : "pages"} read</span>
      )}
      {elapsed != null && (
        <span>{elapsed >= 60 ? `${Math.floor(elapsed / 60)}m ` : ""}{elapsed % 60}s elapsed</span>
      )}
    </p>
  );
}

export function DocumentTypeActions({ document, busy, onSelect }: {
  document: Doc;
  busy: boolean;
  onSelect: (type: "notes" | "exam") => void;
}) {
  if (document.status !== "needs_confirmation" &&
      !(document.doc_type_source === "auto" && ["ready", "failed"].includes(document.status))) {
    return null;
  }
  return (
    <div className="confirm" role="group" aria-label="Choose document type">
      {document.status === "ready" && <span>Change type</span>}
      <button
        disabled={busy || (document.status === "ready" && document.doc_type === "notes")}
        onClick={() => onSelect("notes")}
      >
        Use notes
      </button>
      <button
        disabled={busy || (document.status === "ready" && document.doc_type === "exam")}
        onClick={() => onSelect("exam")}
      >
        Use exam
      </button>
    </div>
  );
}

export function DocumentProgressPanel({ document, busy, onSelectType, onOpen }: {
  document: Doc;
  busy: boolean;
  onSelectType: (type: "notes" | "exam") => void;
  onOpen: () => void;
}) {
  const stage = document.progress?.stage ?? document.status;
  return (
    <section className={`generation-panel generation-${document.status}`} aria-label="Quiz progress">
      <div>
        <div role="status">
          <h3>{progressLabel(document)}</h3>
          <p className="generation-filename">{document.filename}</p>
          {stage === "needs_confirmation" && <p>Choose a document type to continue.</p>}
          {stage === "retrying" && <p>The worker will try again automatically.</p>}
          {document.error_message && <p className="warning">{document.error_message}</p>}
        </div>
        <ProgressDetails document={document} />
      </div>
      {document.status === "ready" ? (
        <button className="outline" disabled={busy} onClick={onOpen}>Open quiz →</button>
      ) : (
        <DocumentTypeActions document={document} busy={busy} onSelect={onSelectType} />
      )}
    </section>
  );
}
