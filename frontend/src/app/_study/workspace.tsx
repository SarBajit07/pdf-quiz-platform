import { useState } from "react";
import { useAuth } from "./session";
import { useDocuments } from "./use-documents";
import { useAction } from "./use-action";
import type { Quiz } from "./types";
import { QuizSession } from "./quiz-session";
import { UploadForm } from "./upload-form";
import { Notice } from "./notice";
import {
  DocumentProgressPanel,
  DocumentTypeActions,
  ProgressDetails,
  progressLabel,
} from "./document-progress";
export function Workspace() {
  const { request } = useAuth();
  const { busy, error, setError, run } = useAction();
  const { docs, load, addUploadedDocument, markDocumentQueued } = useDocuments(setError);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [trackedId, setTrackedId] = useState<string>();
  const tracked = docs.find((doc) => doc.id === trackedId) ?? docs.find(
    (doc) => ["queued", "processing", "needs_confirmation"].includes(doc.status),
  );
  const quizDocumentStatus = docs.find((doc) => doc.id === quiz?.document_id)?.status;
  const open = (id: string) =>
    void run(async () =>
      setQuiz(await request<Quiz>("/documents/" + id + "/quiz")),
    );
  const confirmType = (id: string, selected: "notes" | "exam") =>
    void run(async () => {
      await request("/documents/" + id + "/type", {
        method: "PATCH",
        body: JSON.stringify({ doc_type: selected }),
      });
      markDocumentQueued(id);
      setTrackedId(id);
      await load();
    });
  const remove = (id: string) => {
    if (!window.confirm("Delete this document, its quizzes and all attempts?"))
      return;
    void run(async () => {
      await request("/documents/" + id, { method: "DELETE" });
      await load();
    });
  };
  return (
    <>
      <div className="workspace">
        <aside className="side">
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>
            A better way
            <br />
            to <em>remember.</em>
          </h1>
          <p>Every page can become a question worth answering.</p>
          <div className="stat">
            <b>{String(docs.length).padStart(2, "0")}</b>
            <span>documents in your library</span>
          </div>
        </aside>
        <div className="content">
          {quiz ? (
            <QuizSession
              initial={quiz}
              documentStatus={quizDocumentStatus}
              onBack={() => setQuiz(null)}
              onRegenerated={(id) => {
                markDocumentQueued(id);
                setTrackedId(id);
                setQuiz(null);
                void load();
              }}
            />
          ) : (
            <>
              <div className="heading">
                <div>
                  <p className="eyebrow">THE LIBRARY</p>
                  <h2>Start with a document.</h2>
                  <p>Text-based PDFs work best.</p>
                </div>
              </div>
              <UploadForm onUploaded={(document) => {
                setTrackedId(document.id);
                addUploadedDocument(document);
              }} />
              {tracked && (
                <DocumentProgressPanel
                  document={tracked}
                  busy={busy}
                  onSelectType={(type) => confirmType(tracked.id, type)}
                  onOpen={() => open(tracked.id)}
                />
              )}
              <div className="heading library-heading">
                <div>
                  <p className="eyebrow">RECENT WORK</p>
                  <h2>Your library</h2>
                </div>
                <button className="link" onClick={() => void load()}>
                  Refresh ↻
                </button>
              </div>
              {docs.length === 0 ? (
                <p className="empty">
                  Your desk is clear. Upload a PDF to begin.
                </p>
              ) : (
                <div className="documents">
                  {docs.map((d) => (
                    <article className="document" key={d.id}>
                      <div className="pdf">PDF</div>
                      <div className="doc-main">
                        <h3>{d.filename}</h3>
                        {(d.doc_type || d.generated_question_count !== null) && (
                          <p>{[d.doc_type, d.generated_question_count == null
                            ? null
                            : `${d.generated_question_count} questions`,
                          ].filter(Boolean).join(" · ")}</p>
                        )}
                        <ProgressDetails document={d} />
                        {d.error_message && (
                          <p className="warning">{d.error_message}</p>
                        )}
                        <DocumentTypeActions
                          document={d}
                          busy={busy}
                          onSelect={(type) => confirmType(d.id, type)}
                        />
                      </div>
                      <div className="doc-actions">
                        <span className={"status " + d.status}>
                          {progressLabel(d)}
                        </span>
                        {d.generated_question_count !== null && (
                          <button
                            className="outline"
                            disabled={busy}
                            onClick={() => open(d.id)}
                          >
                            Open quiz →
                          </button>
                        )}
                        <button
                          className="link danger"
                          disabled={d.status === "processing" || busy}
                          onClick={() => remove(d.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <Notice message={error} dismiss={() => setError("")} />
    </>
  );
}
