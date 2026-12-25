import { useEffect, useRef, useState } from "react";
import { FileText, Search, Send, Trash2, Upload } from "lucide-react";
import type { RagDocument, RagQueryRecord } from "../types";
import { apiJson, formatBytes, formatRelativeTime } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

export function RagView() {
  const [documents, setDocuments] = useState<RagDocument[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [embeddingModel, setEmbeddingModel] = useState("gemini-embedding-2");
  const [queries, setQueries] = useState<RagQueryRecord[]>([]);
  const [activeQuery, setActiveQuery] = useState<RagQueryRecord | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [topK, setTopK] = useState(5);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState("");
  const [querying, setQuerying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    try {
      const data = await apiJson<{
        documents: RagDocument[];
        totalChunks: number;
        queries: RagQueryRecord[];
        embeddingModel: string;
      }>("/api/rag/documents");
      setDocuments(data.documents);
      setTotalChunks(data.totalChunks);
      setQueries(data.queries);
      setEmbeddingModel(data.embeddingModel);
      if (data.queries.length > 0 && !activeQuery) {
        setActiveQuery(data.queries[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load RAG documents.");
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUploadFile = async (file: File) => {
    setError(null);
    setUploading(true);
    setUploadStage(`Extracting text, chunking, and embedding "${file.name}"...`);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await apiJson<{ document: RagDocument }>("/api/rag/upload", {
        method: "POST",
        body: formData,
      });
      setUploadStage("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setUploadStage("");
      await loadData();
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLoadSample = async () => {
    setError(null);
    setUploading(true);
    setUploadStage("Chunking and generating real embeddings for sample architecture brief...");
    try {
      await apiJson<{ document: RagDocument }>("/api/rag/load-sample", { method: "POST" });
      setUploadStage("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not index sample document.");
      setUploadStage("");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
    setError(null);
    try {
      await apiJson(`/api/rag/documents/${id}`, { method: "DELETE" });
      setSelectedDocIds((prev) => prev.filter((d) => d !== id));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document.");
    }
  };

  const toggleDocFilter = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || querying) return;
    setError(null);
    setQuerying(true);
    try {
      const { result } = await apiJson<{ result: RagQueryRecord }>("/api/rag/query", {
        method: "POST",
        body: JSON.stringify({
          question: question.trim(),
          topK,
          documentFilterIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        }),
      });
      setActiveQuery(result);
      setQueries((prev) => [result, ...prev]);
      setQuestion("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "RAG query failed.");
    } finally {
      setQuerying(false);
    }
  };

  const indexedDocs = documents.filter((d) => d.status === "indexed");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Document Intelligence (RAG)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload PDF, DOCX, TXT, or Markdown files. Text is chunked, embedded with{" "}
            <span className="font-mono text-xs text-slate-800">{embeddingModel}</span>, indexed on disk, and searched by cosine similarity.
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums shrink-0">
          {indexedDocs.length} indexed docs · {totalChunks} vector chunks
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-xs font-semibold underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Upload & Document Index */}
        <div className="xl:col-span-4 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-display font-semibold text-slate-900 mb-3">
              Upload Documents
            </h2>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleUploadFile(file);
              }}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
                dragging
                  ? "border-violet-600 bg-violet-50"
                  : "border-slate-300 bg-slate-50/70 hover:border-slate-400"
              }`}
            >
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-800">
                Drop PDF, DOCX, TXT, or MD here
              </p>
              <p className="text-xs text-slate-500 mt-1">Maximum file size 15 MB</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadFile(f);
                }}
                className="hidden"
              />
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2 px-4 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 text-white text-xs font-medium transition-colors"
                >
                  {uploading ? "Indexing..." : "Choose File"}
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleLoadSample}
                  className="w-full py-2 px-4 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-medium transition-colors"
                >
                  Load & Embed Sample Brief
                </button>
              </div>
              {uploadStage && (
                <p className="mt-3 text-xs text-violet-700 font-medium">{uploadStage}</p>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Indexed Knowledge Base
              </h2>
              {selectedDocIds.length > 0 && (
                <button
                  onClick={() => setSelectedDocIds([])}
                  className="text-xs text-blue-600 hover:text-blue-800"
                >
                  Clear filter
                </button>
              )}
            </div>

            {documents.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No documents uploaded yet. Upload a file or click Load & Embed Sample Brief to populate real vector embeddings.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <div key={doc.id} className="py-3 flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={doc.status !== "indexed"}
                        onChange={() => toggleDocFilter(doc.id)}
                        title="Filter queries to this document"
                        className="mt-1 accent-violet-700 rounded shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {doc.name}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                          <span
                            className={
                              doc.status === "indexed"
                                ? "text-emerald-700 font-medium"
                                : doc.status === "failed"
                                  ? "text-red-700 font-medium"
                                  : "text-amber-700 font-medium"
                            }
                          >
                            {doc.status === "indexed" ? "Indexed" : doc.status === "failed" ? "Failed" : "Processing"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.chunkCount} chunks</span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.pageCount} pg/sec</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(doc.sizeBytes)}</span>
                          {doc.isDemo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Sample</span>
                            </>
                          )}
                        </div>
                        {doc.error && (
                          <p className="text-xs text-red-600 mt-1">{doc.error}</p>
                        )}
                      </div>
                      <button
                        onClick={() => handleDeleteDoc(doc.id)}
                        aria-label={`Delete ${doc.name}`}
                        title="Delete document and its embeddings"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: Ask Your Documents + Vector Retrieval Inspector */}
        <div className="xl:col-span-8 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  Ask Your Documents
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Answers are grounded strictly in retrieved document passages with inline citations.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="rag-topk">Top-K chunks:</label>
                <select
                  id="rag-topk"
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs bg-white tabular-nums"
                >
                  {[3, 5, 7, 10].map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  indexedDocs.length > 0
                    ? "Ask a question grounded in your uploaded documents..."
                    : "Upload or load a document first to query it..."
                }
                disabled={querying || indexedDocs.length === 0}
                className="flex-1 rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-4 py-2.5 text-sm outline-none disabled:bg-slate-50"
              />
              <button
                type="submit"
                disabled={querying || !question.trim() || indexedDocs.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                {querying ? "Searching..." : "Ask Documents"}
              </button>
            </form>

            {indexedDocs.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  "What chunk size and overlap policy is used?",
                  "How does the system prevent hallucinations?",
                  "What is the CEO's phone number?",
                ].map((sampleQ) => (
                  <button
                    key={sampleQ}
                    type="button"
                    onClick={() => setQuestion(sampleQ)}
                    className="text-xs px-2.5 py-1 rounded-md bg-slate-100 hover:bg-violet-50 text-slate-700 hover:text-violet-800 transition-colors"
                  >
                    {sampleQ}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Active Answer + Sources */}
          {activeQuery && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="pb-4 border-b border-slate-100">
                <div className="text-xs text-slate-500 flex items-center gap-2 mb-1">
                  <span className="font-medium text-slate-700">Question</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(activeQuery.timestamp)}</span>
                  <span aria-hidden="true">·</span>
                  <span className={activeQuery.grounded ? "text-emerald-700 font-medium" : "text-amber-700 font-medium"}>
                    {activeQuery.grounded ? "Grounded in context" : "Insufficient match in documents"}
                  </span>
                </div>
                <h3 className="text-base font-display font-semibold text-slate-900">
                  {activeQuery.question}
                </h3>
              </div>

              <MarkdownRenderer content={activeQuery.answer} />

              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center gap-2 mb-3">
                  <Search className="w-4 h-4 text-slate-400" />
                  <h4 className="text-sm font-display font-semibold text-slate-900">
                    Retrieved Vector Chunks ({activeQuery.retrievedChunks.length})
                  </h4>
                </div>
                <div className="space-y-3">
                  {activeQuery.retrievedChunks.map((chunk, i) => (
                    <div
                      key={chunk.id}
                      className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 mb-1.5">
                        <span className="font-medium text-slate-900">
                          {i + 1}. {chunk.documentName} · {chunk.pageOrSection}
                        </span>
                        <span className="font-mono tabular-nums text-violet-700">
                          Similarity: {chunk.score.toFixed(4)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{chunk.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Query History */}
          {queries.length > 1 && (
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-display font-semibold text-slate-900 mb-3">
                Recent RAG Queries
              </h3>
              <div className="divide-y divide-slate-100">
                {queries.map((q) => (
                  <button
                    key={q.id}
                    onClick={() => setActiveQuery(q)}
                    className={`w-full py-2.5 text-left px-2 -mx-2 rounded-md transition-colors ${
                      activeQuery?.id === q.id ? "bg-violet-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-900 truncate">{q.question}</div>
                    <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {q.retrievedChunks.length} sources · {formatRelativeTime(q.timestamp)}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
