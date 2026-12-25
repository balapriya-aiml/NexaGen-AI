import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Play } from "lucide-react";
import type { ToolLog } from "../types";
import { apiJson, formatRelativeTime, isSafeHttpUrl } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface ToolCatalogItem {
  name: string;
  title: string;
  description: string;
  samplePrompt: string;
}

interface ToolsRunResponse {
  answer: string;
  executedCalls: Array<{
    toolName: string;
    args: Record<string, unknown>;
    result: unknown;
    status: "completed" | "failed";
    durationMs: number;
  }>;
  sources: Array<{ title?: string; url: string }>;
  usedGoogleSearch: boolean;
  model: string;
}

export function ToolsView() {
  const [catalog, setCatalog] = useState<ToolCatalogItem[]>([]);
  const [declarations, setDeclarations] = useState<unknown[]>([]);
  const [logs, setLogs] = useState<ToolLog[]>([]);
  const [prompt, setPrompt] = useState(
    "Calculate compound interest on $12,500 at 6.5% annual interest for 8 years compounded monthly, and give me today's UTC date."
  );
  const [enableSearch, setEnableSearch] = useState(true);
  const [running, setRunning] = useState(false);
  const [response, setResponse] = useState<ToolsRunResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSchema, setShowSchema] = useState(false);

  const loadTools = async () => {
    try {
      const data = await apiJson<{
        catalog: ToolCatalogItem[];
        declarations: unknown[];
        logs: ToolLog[];
      }>("/api/tools");
      setCatalog(data.catalog);
      setDeclarations(data.declarations);
      setLogs(data.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tools catalog.");
    }
  };

  useEffect(() => {
    loadTools();
  }, []);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || running) return;
    setError(null);
    setRunning(true);
    try {
      const res = await apiJson<ToolsRunResponse>("/api/tools/run", {
        method: "POST",
        body: JSON.stringify({ prompt: prompt.trim(), enableSearch }),
      });
      setResponse(res);
      await loadTools();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Function calling run failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            AI Tools & Function Calling
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gemini inspects your request, selects matching tool declarations, validates arguments, executes real server functions, and synthesizes the final response.
          </p>
        </div>
        <button
          onClick={() => setShowSchema((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap self-start sm:self-auto"
        >
          {showSchema ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {showSchema ? "Hide Declarations" : "View Tool Schemas"}
        </button>
      </div>

      {/* Tool Catalog */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {catalog.map((tool) => (
          <button
            key={tool.name}
            onClick={() => setPrompt(tool.samplePrompt)}
            className="text-left bg-white border border-slate-200 hover:border-violet-300 rounded-xl p-4 transition-colors flex flex-col justify-between gap-2"
          >
            <div>
              <div className="text-sm font-display font-semibold text-slate-900">{tool.title}</div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{tool.description}</p>
            </div>
            <span className="text-[11px] font-medium text-blue-600">Use sample prompt</span>
          </button>
        ))}
      </div>

      {showSchema && (
        <section className="bg-slate-900 text-slate-100 rounded-xl p-5 overflow-x-auto">
          <div className="text-xs font-medium text-slate-400 mb-2">
            Registered Gemini Function Declarations
          </div>
          <pre className="text-xs font-mono leading-relaxed">
            {JSON.stringify(declarations, null, 2)}
          </pre>
        </section>
      )}

      {/* Runner */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <form onSubmit={handleRun} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-display font-semibold text-slate-900">
              Tool Calling Playground
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSearch}
                onChange={(e) => setEnableSearch(e.target.checked)}
                className="accent-violet-700"
              />
              Enable Google Search web grounding
            </label>
          </div>

          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Ask Gemini to compute math, check current time, analyze text, plan a project, or search the web..."
            className="w-full rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 p-3.5 text-sm outline-none"
          />

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Model decides automatically which tool(s) to invoke.
            </span>
            <button
              type="submit"
              disabled={running || !prompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              {running ? "Executing..." : "Run with Tools"}
            </button>
          </div>
        </form>

        {error && (
          <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
      </section>

      {/* Response + Executed Tool Trace */}
      {response && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Final Gemini Response
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {response.executedCalls.length} custom call{response.executedCalls.length === 1 ? "" : "s"}
                {response.usedGoogleSearch ? " · Web Search grounded" : ""}
              </span>
            </div>
            <MarkdownRenderer content={response.answer} />

            {response.sources.length > 0 && (
              <div className="pt-4 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-2">Web Sources</div>
                <div className="space-y-1.5">
                  {response.sources
                    .filter((s) => isSafeHttpUrl(s.url))
                    .map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 underline underline-offset-2 truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{s.title || s.url}</span>
                      </a>
                    ))}
                </div>
              </div>
            )}
          </section>

          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-display font-semibold text-slate-900 mb-3">
              Calls Executed in This Turn
            </h2>
            {response.executedCalls.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                {response.usedGoogleSearch
                  ? "Gemini handled this query using built-in Google Search grounding."
                  : "Gemini answered directly without needing a custom function call."}
              </p>
            ) : (
              <div className="space-y-3">
                {response.executedCalls.map((call, idx) => (
                  <div key={idx} className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-violet-800">{call.toolName}</span>
                      <span className="tabular-nums text-slate-500">
                        {call.status} · {call.durationMs} ms
                      </span>
                    </div>
                    <pre className="text-[11px] font-mono bg-white border border-slate-200 rounded p-2 overflow-x-auto text-slate-700">
                      Args: {JSON.stringify(call.args, null, 2)}
                    </pre>
                    <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 rounded p-2 overflow-x-auto">
                      {JSON.stringify(call.result, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Persistent Tool Execution Log Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-display font-semibold text-slate-900">
            Tool Execution Logs
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">{logs.length} recorded</span>
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No tool executions logged yet. Run a prompt above to record real function calls.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Tool</th>
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 pr-4 font-medium">Arguments</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Duration</th>
                  <th className="py-2.5 font-medium text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {log.toolName}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600 whitespace-nowrap">{log.source}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600 max-w-xs truncate">
                      {JSON.stringify(log.args)}
                    </td>
                    <td
                      className={`py-2.5 pr-4 font-medium whitespace-nowrap ${
                        log.status === "completed" ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {log.status}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {log.durationMs} ms
                    </td>
                    <td className="py-2.5 text-right text-slate-500 whitespace-nowrap">
                      {formatRelativeTime(log.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
