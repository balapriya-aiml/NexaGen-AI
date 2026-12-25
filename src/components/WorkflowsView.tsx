import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Circle, Loader2, Play, XCircle } from "lucide-react";
import type { WorkflowRun } from "../types";
import { apiJson, formatRelativeTime, readSseStream } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

const SAMPLE_WORKFLOW = {
  title: "Capstone Planning & Calculation Workflow",
  request:
    "Plan a 4-week milestone schedule for launching a Generative AI RAG web app, calculate total study/build hours at 2.5 hours per day for 28 days, and include today's UTC date as the start timestamp.",
};

export function WorkflowsView() {
  const [workflows, setWorkflows] = useState<WorkflowRun[]>([]);
  const [activeWf, setActiveWf] = useState<WorkflowRun | null>(null);
  const [title, setTitle] = useState(SAMPLE_WORKFLOW.title);
  const [requestText, setRequestText] = useState(SAMPLE_WORKFLOW.request);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWorkflows = async () => {
    try {
      const data = await apiJson<{ workflows: WorkflowRun[] }>("/api/workflows");
      setWorkflows(data.workflows);
      if (data.workflows.length > 0 && !activeWf) {
        setActiveWf(data.workflows[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workflows.");
    }
  };

  useEffect(() => {
    loadWorkflows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runPipeline = async (wfTitle: string, wfRequest: string) => {
    if (!wfRequest.trim() || running) return;
    setError(null);
    setRunning(true);

    try {
      const res = await fetch("/api/workflows/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: wfTitle.trim() || "Automated AI Workflow", request: wfRequest.trim() }),
      });

      await readSseStream(res, (event, payload) => {
        if (event === "workflow_started" || event === "workflow_update") {
          const updated = payload as unknown as WorkflowRun;
          setActiveWf(updated);
        } else if (event === "workflow_completed") {
          const done = payload as unknown as WorkflowRun;
          setActiveWf(done);
          setWorkflows((prev) => [done, ...prev.filter((w) => w.id !== done.id)]);
        } else if (event === "workflow_failed") {
          const failed = payload.workflow as WorkflowRun | undefined;
          if (failed) {
            setActiveWf(failed);
            setWorkflows((prev) => [failed, ...prev.filter((w) => w.id !== failed.id)]);
          }
          setError(String(payload.error || "Workflow failed."));
        } else if (event === "error") {
          setError(String(payload.error || "Workflow stream error."));
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Workflow execution failed.");
    } finally {
      setRunning(false);
    }
  };

  const renderStatusIcon = (status: string) => {
    if (status === "completed") return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    if (status === "processing") return <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />;
    if (status === "failed") return <XCircle className="w-4 h-4 text-red-600 shrink-0" />;
    return <Circle className="w-4 h-4 text-slate-300 shrink-0" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            AI Workflow Automation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Sequential 7-stage execution connecting objective parsing, vector retrieval, tool selection, execution, and synthesis.
          </p>
        </div>
        <button
          disabled={running}
          onClick={() => {
            setTitle(SAMPLE_WORKFLOW.title);
            setRequestText(SAMPLE_WORKFLOW.request);
            runPipeline(SAMPLE_WORKFLOW.title, SAMPLE_WORKFLOW.request);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto"
        >
          <Play className="w-4 h-4" />
          Run Sample Workflow
        </button>
      </div>

      {/* Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Workflow title"
            className="rounded-lg border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3.5 py-2 text-sm outline-none"
          />
          <input
            type="text"
            value={requestText}
            onChange={(e) => setRequestText(e.target.value)}
            placeholder="Describe the request to automate..."
            className="md:col-span-2 rounded-lg border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3.5 py-2 text-sm outline-none"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Automatically queries indexed RAG documents if any are uploaded.
          </span>
          <button
            disabled={running || !requestText.trim()}
            onClick={() => runPipeline(title, requestText)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 text-white text-sm font-medium whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            {running ? "Executing..." : "Execute Workflow"}
          </button>
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
      </section>

      {/* Pipeline Visualization */}
      {activeWf && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                {activeWf.title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Status: <span className="capitalize font-medium text-slate-800">{activeWf.status}</span>
                {activeWf.isDemo ? " · Sample Demonstration" : ` · ${formatRelativeTime(activeWf.startedAt)}`}
              </p>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {activeWf.toolCalls.length} tool call{activeWf.toolCalls.length === 1 ? "" : "s"} ·{" "}
              {activeWf.retrievedSources.length} doc source{activeWf.retrievedSources.length === 1 ? "" : "s"}
            </div>
          </div>

          {/* Horizontal visual stage chain */}
          <div className="overflow-x-auto pb-2">
            <div className="flex items-stretch gap-2 min-w-[920px]">
              {activeWf.steps.map((step, i) => (
                <div key={step.id} className="flex items-center gap-2 flex-1">
                  <div
                    className={`flex-1 rounded-xl border p-3.5 h-full flex flex-col justify-between transition-colors ${
                      step.status === "completed"
                        ? "bg-emerald-50/40 border-emerald-200"
                        : step.status === "processing"
                          ? "bg-blue-50/50 border-blue-300"
                          : step.status === "failed"
                            ? "bg-red-50/50 border-red-200"
                            : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-2">
                      {renderStatusIcon(step.status)}
                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                        Step {i + 1}
                      </span>
                    </div>
                    <div className="text-xs font-display font-semibold text-slate-900 leading-snug">
                      {step.label}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">{step.detail}</div>
                    {typeof step.durationMs === "number" && (
                      <div className="text-[10.5px] font-mono tabular-nums text-slate-400 mt-2">
                        {step.durationMs} ms
                      </div>
                    )}
                  </div>
                  {i < activeWf.steps.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Summary + Tool Call Details */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-slate-100">
            <div className="lg:col-span-8">
              <h3 className="text-sm font-display font-semibold text-slate-900 mb-2">
                Completion Summary
              </h3>
              {activeWf.summary ? (
                <MarkdownRenderer content={activeWf.summary} />
              ) : (
                <p className="text-xs text-slate-500">
                  {activeWf.status === "processing"
                    ? "Pipeline stages are executing sequentially..."
                    : activeWf.error || "No summary produced."}
                </p>
              )}
            </div>

            <div className="lg:col-span-4 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900">
                Execution Log & Tool Calls
              </h3>
              {activeWf.toolCalls.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3">
                  No custom tool calls recorded for this run.
                </p>
              ) : (
                activeWf.toolCalls.map((tc, idx) => (
                  <div key={idx} className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                    <div className="text-xs font-mono font-semibold text-violet-800">{tc.toolName}</div>
                    <pre className="text-[10.5px] font-mono bg-white border border-slate-200 rounded p-2 overflow-x-auto text-slate-700">
                      {JSON.stringify(tc.result, null, 2)}
                    </pre>
                  </div>
                ))
              )}

              {activeWf.retrievedSources.length > 0 && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-xs font-semibold text-slate-800 mb-1">Retrieved RAG Sources</div>
                  <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4">
                    {activeWf.retrievedSources.map((src) => (
                      <li key={src}>{src}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* History list */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-display font-semibold text-slate-900 mb-3">
          Workflow Execution History
        </h2>
        <div className="divide-y divide-slate-100">
          {workflows.map((wf) => (
            <button
              key={wf.id}
              onClick={() => setActiveWf(wf)}
              className={`w-full py-3 px-2 -mx-2 text-left rounded-md flex items-center justify-between gap-4 transition-colors ${
                activeWf?.id === wf.id ? "bg-violet-50" : "hover:bg-slate-50"
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 truncate">{wf.title}</div>
                <div className="text-xs text-slate-500 mt-0.5 truncate">{wf.request}</div>
              </div>
              <div className="text-xs text-slate-500 shrink-0 tabular-nums text-right">
                <div className="capitalize font-medium text-slate-700">{wf.status}</div>
                <div>{wf.isDemo ? "Sample Demo" : formatRelativeTime(wf.startedAt)}</div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
