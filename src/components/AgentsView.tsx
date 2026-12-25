import { useEffect, useState } from "react";
import { BookOpen, Code2, ExternalLink, Play, Search } from "lucide-react";
import type { AgentRun, AgentStep, AgentType } from "../types";
import { apiJson, formatRelativeTime, isSafeHttpUrl, readSseStream } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

const AGENT_DEFS: Array<{
  type: AgentType;
  title: string;
  desc: string;
  sample: string;
  icon: typeof Search;
}> = [
  {
    type: "research",
    title: "Research Agent",
    desc: "Understands research goals, uses Google Search & analysis tools, and produces a structured report with citations.",
    sample: "Research the latest approaches to evaluating RAG faithfulness and hallucination rates, and compare Ragas vs TruLens.",
    icon: Search,
  },
  {
    type: "study",
    title: "Study Assistant Agent",
    desc: "Converts learning goals into structured study plans, topic breakdowns, and practice questions with answer keys.",
    sample: "Create a 5-day intensive study plan to master Transformers, vector databases, and prompt engineering with 5 quiz questions.",
    icon: BookOpen,
  },
  {
    type: "coding",
    title: "Coding Agent",
    desc: "Generates typed code, explains logic clearly, and reviews edge cases or potential bugs.",
    sample: "Design a production-ready TypeScript LRU cache with O(1) get/put, TTL expiry, and identify 3 subtle bugs engineers often miss.",
    icon: Code2,
  },
];

const STATUS_STYLE: Record<string, string> = {
  pending: "text-slate-500",
  processing: "text-blue-700 font-medium",
  completed: "text-emerald-700 font-medium",
  failed: "text-red-700 font-medium",
};

export function AgentsView() {
  const [selectedType, setSelectedType] = useState<AgentType>("research");
  const [objective, setObjective] = useState(AGENT_DEFS[0].sample);
  const [maxSteps, setMaxSteps] = useState(4);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [activeRun, setActiveRun] = useState<AgentRun | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = async () => {
    try {
      const data = await apiJson<{ runs: AgentRun[] }>("/api/agents/runs");
      setRuns(data.runs);
      if (data.runs.length > 0 && !activeRun) {
        setActiveRun(data.runs[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agent history.");
    }
  };

  useEffect(() => {
    loadRuns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectAgent = (def: (typeof AGENT_DEFS)[number]) => {
    setSelectedType(def.type);
    setObjective(def.sample);
  };

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim() || running) return;
    setError(null);
    setRunning(true);

    const placeholder: AgentRun = {
      id: "pending_run",
      agentType: selectedType,
      objective: objective.trim(),
      status: "processing",
      steps: [],
      finalReport: "",
      sources: [],
      startedAt: new Date().toISOString(),
    };
    setActiveRun(placeholder);

    try {
      const res = await fetch("/api/agents/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentType: selectedType, objective: objective.trim(), maxSteps }),
      });

      await readSseStream(res, (event, payload) => {
        if (event === "run_started") {
          setActiveRun((prev) => ({
            ...(prev ?? placeholder),
            id: String(payload.id),
            status: "processing",
            steps: [],
          }));
        } else if (event === "step") {
          const step = payload as unknown as AgentStep;
          setActiveRun((prev) => (prev ? { ...prev, steps: [...prev.steps, step] } : prev));
        } else if (event === "step_update") {
          const updated = payload as unknown as AgentStep;
          setActiveRun((prev) =>
            prev
              ? {
                  ...prev,
                  steps: prev.steps.map((s) => (s.id === updated.id ? updated : s)),
                }
              : prev
          );
        } else if (event === "run_completed") {
          const done = payload as unknown as AgentRun;
          setActiveRun(done);
          setRuns((prev) => [done, ...prev.filter((r) => r.id !== done.id)]);
        } else if (event === "run_failed") {
          const failedRun = payload.run as AgentRun | undefined;
          if (failedRun) {
            setActiveRun(failedRun);
            setRuns((prev) => [failedRun, ...prev.filter((r) => r.id !== failedRun.id)]);
          }
          setError(String(payload.error || "Agent execution failed."));
        } else if (event === "error") {
          setError(String(payload.error || "Agent execution error."));
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run agent.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
          Autonomous AI Agents
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Each agent executes the full lifecycle: Understand Task → Decide Action → Use Tool → Process Result → Respond.
        </p>
      </div>

      {/* Agent selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {AGENT_DEFS.map((def) => {
          const Icon = def.icon;
          const active = selectedType === def.type;
          return (
            <button
              key={def.type}
              onClick={() => selectAgent(def)}
              className={`text-left rounded-xl p-5 border transition-colors ${
                active
                  ? "bg-violet-50/60 border-violet-600"
                  : "bg-white border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <Icon className={`w-4 h-4 ${active ? "text-violet-700" : "text-slate-500"}`} />
                <span className="text-sm font-display font-semibold text-slate-900">{def.title}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{def.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Launcher form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <form onSubmit={handleLaunch} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-display font-semibold text-slate-900">
              Agent Objective
            </label>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <label htmlFor="agent-max-steps">Max tool iterations:</label>
              <select
                id="agent-max-steps"
                value={maxSteps}
                onChange={(e) => setMaxSteps(Number(e.target.value))}
                className="rounded-md border border-slate-300 px-2 py-1 text-xs bg-white tabular-nums"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            rows={3}
            className="w-full rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 p-3.5 text-sm outline-none"
          />

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Real-time lifecycle streamed via Server-Sent Events
            </span>
            <button
              type="submit"
              disabled={running || !objective.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              {running ? "Executing Agent..." : "Run Agent"}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-3 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
      </section>

      {/* Execution trace + output + history */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 space-y-5">
          {activeRun && (
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Execution Lifecycle
                </h2>
                <span className={`text-xs capitalize ${STATUS_STYLE[activeRun.status] || "text-slate-600"}`}>
                  {activeRun.status}
                </span>
              </div>

              <div className="space-y-3">
                {activeRun.steps.length === 0 ? (
                  <p className="text-xs text-slate-500">Initializing agent runtime...</p>
                ) : (
                  activeRun.steps.map((step, i) => (
                    <div key={step.id} className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {i + 1}. {step.title}
                        </span>
                        <span className={`capitalize shrink-0 ${STATUS_STYLE[step.status] || "text-slate-500"}`}>
                          {step.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{step.detail}</p>
                      {step.toolName && step.toolArgs && (
                        <pre className="mt-2 text-[10.5px] font-mono bg-white border border-slate-200 rounded p-2 overflow-x-auto text-slate-700">
                          {JSON.stringify(step.toolArgs)}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-display font-semibold text-slate-900 mb-3">
              Run History
            </h2>
            <div className="divide-y divide-slate-100">
              {runs.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setActiveRun(r)}
                  className={`w-full py-2.5 px-2 -mx-2 text-left rounded-md transition-colors ${
                    activeRun?.id === r.id ? "bg-violet-50" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-medium text-slate-900 truncate">{r.objective}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <span className="capitalize">{r.agentType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{r.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{r.isDemo ? "Sample Demo" : formatRelativeTime(r.startedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 min-h-[340px]">
          {activeRun ? (
            <div className="space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <div className="text-xs text-slate-500 mb-1 flex items-center gap-2">
                  <span className="capitalize font-medium text-slate-700">{activeRun.agentType} Agent</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{activeRun.status}</span>
                  {activeRun.isDemo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Sample Demonstration</span>
                    </>
                  )}
                </div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  {activeRun.objective}
                </h2>
              </div>

              {activeRun.finalReport ? (
                <MarkdownRenderer content={activeRun.finalReport} />
              ) : activeRun.status === "processing" ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  Agent is executing reasoning and tool calls. Final report will appear automatically...
                </p>
              ) : (
                <p className="text-sm text-red-600 py-4">{activeRun.error || "No final report generated."}</p>
              )}

              {activeRun.sources && activeRun.sources.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-700 mb-2">Verified Web Sources</div>
                  <div className="space-y-1.5">
                    {activeRun.sources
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
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-12 text-center">
              Select an agent above and launch a run to inspect its autonomous lifecycle and structured output.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
