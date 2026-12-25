import { useState } from "react";
import { Check, Copy, Play } from "lucide-react";
import { apiJson, copyToClipboard } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface PromptTemplate {
  id: string;
  title: string;
  systemPrompt: string;
  userPrompt: string;
  length: "concise" | "balanced" | "detailed";
  temperature: number;
}

const TEMPLATES: PromptTemplate[] = [
  {
    id: "explain-tech",
    title: "Explain a technical topic",
    systemPrompt:
      "You are a senior systems educator. Explain complex technical topics clearly using a real-world analogy, step-by-step architecture, and one concrete takeaway.",
    userPrompt: "Explain how Retrieval-Augmented Generation (RAG) reduces hallucinations in LLM applications.",
    length: "balanced",
    temperature: 0.4,
  },
  {
    id: "gen-docs",
    title: "Generate professional documentation",
    systemPrompt:
      "You are a technical documentation writer. Produce clean Markdown API documentation with Overview, Endpoint Signature, Parameters Table, Response Schema, and Error Handling.",
    userPrompt: "Document a POST /api/rag/query REST endpoint that accepts question, topK, and documentFilterIds.",
    length: "detailed",
    temperature: 0.2,
  },
  {
    id: "summarize-paper",
    title: "Summarize a research paper",
    systemPrompt:
      "You are an AI research analyst. Summarize research concepts into: Core Contribution, Methodology, Key Strengths, Limitations, and Practical Impact.",
    userPrompt: "Summarize the key ideas behind the 'Attention Is All You Need' Transformer paper for undergraduate CS students.",
    length: "balanced",
    temperature: 0.3,
  },
  {
    id: "gen-python",
    title: "Generate Python code",
    systemPrompt:
      "You are a principal Python engineer. Write clean, typed, PEP 8 compliant Python code with docstrings, edge-case guards, and a short usage example.",
    userPrompt: "Write a Python function that splits a long text document into overlapping chunks preferring sentence boundaries.",
    length: "balanced",
    temperature: 0.2,
  },
  {
    id: "study-timetable",
    title: "Create a study timetable",
    systemPrompt:
      "You are an academic learning coach. Build practical, realistic schedules formatted as Markdown tables with clear deliverables and spaced review checkpoints.",
    userPrompt: "Create a 7-day study timetable to learn LLM fine-tuning, embeddings, RAG pipelines, and AI agent evaluation.",
    length: "detailed",
    temperature: 0.6,
  },
  {
    id: "interview-prep",
    title: "Prepare interview questions",
    systemPrompt:
      "You are a hiring manager interviewing AI engineers. Generate thoughtful questions paired with what strong candidates highlight in their answers.",
    userPrompt: "Prepare 6 technical interview questions covering prompt engineering, vector search, and function calling.",
    length: "detailed",
    temperature: 0.5,
  },
];

interface RunOutput {
  output: string;
  model: string;
  latencyMs: number;
  approxWords: number;
  appliedConfig: { length: string; creativityGuidance: number; thinkingLevel: string };
}

export function PromptLabView() {
  const [compareMode, setCompareMode] = useState(false);

  // Prompt A
  const [sysA, setSysA] = useState(TEMPLATES[0].systemPrompt);
  const [userA, setUserA] = useState(TEMPLATES[0].userPrompt);
  const [tempA, setTempA] = useState(0.3);
  const [lenA, setLenA] = useState<"concise" | "balanced" | "detailed">("balanced");
  const [thinkA, setThinkA] = useState<"low" | "medium" | "high">("low");
  const [resA, setResA] = useState<RunOutput | null>(null);

  // Prompt B (for side-by-side comparison)
  const [sysB, setSysB] = useState(
    "You are an imaginative science communicator speaking to curious beginners. Use vivid storytelling metaphors and lively bullet takeaways."
  );
  const [userB, setUserB] = useState(TEMPLATES[0].userPrompt);
  const [tempB, setTempB] = useState(0.9);
  const [lenB, setLenB] = useState<"concise" | "balanced" | "detailed">("concise");
  const [thinkB, setThinkB] = useState<"low" | "medium" | "high">("medium");
  const [resB, setResB] = useState<RunOutput | null>(null);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSlot, setCopiedSlot] = useState<"a" | "b" | null>(null);

  const applyTemplate = (tpl: PromptTemplate) => {
    setSysA(tpl.systemPrompt);
    setUserA(tpl.userPrompt);
    setLenA(tpl.length);
    setTempA(tpl.temperature);
    setUserB(tpl.userPrompt);
  };

  const runSingle = async (
    systemPrompt: string,
    userPrompt: string,
    temperature: number,
    length: string,
    thinkingLevel: string
  ) => {
    return apiJson<RunOutput>("/api/prompt-lab/run", {
      method: "POST",
      body: JSON.stringify({ systemPrompt, userPrompt, temperature, length, thinkingLevel }),
    });
  };

  const handleRun = async () => {
    setError(null);
    setRunning(true);
    try {
      if (compareMode) {
        const [outA, outB] = await Promise.all([
          runSingle(sysA, userA, tempA, lenA, thinkA),
          runSingle(sysB, userB, tempB, lenB, thinkB),
        ]);
        setResA(outA);
        setResB(outB);
      } else {
        const outA = await runSingle(sysA, userA, tempA, lenA, thinkA);
        setResA(outA);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prompt execution failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async (slot: "a" | "b", text: string) => {
    await copyToClipboard(text);
    setCopiedSlot(slot);
    setTimeout(() => setCopiedSlot((prev) => (prev === slot ? null : prev)), 1500);
  };

  return (
    <div className="space-y-6">
      {/* Header & mode switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Prompt Engineering Lab
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Craft system instructions, adjust reasoning depth and style guidance, and compare outputs side by side.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => setCompareMode(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !compareMode ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Single Prompt
            </button>
            <button
              onClick={() => setCompareMode(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                compareMode ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Compare A vs B
            </button>
          </div>
          <button
            onClick={handleRun}
            disabled={running || !userA.trim() || (compareMode && !userB.trim())}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            {running ? "Running..." : compareMode ? "Run Comparison" : "Run Prompt"}
          </button>
        </div>
      </div>

      {/* Templates bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="text-xs font-medium text-slate-500 mb-2.5">Prompt Templates</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => applyTemplate(tpl)}
              className="text-left px-3 py-2 rounded-lg bg-slate-50 hover:bg-violet-50 border border-slate-200/70 hover:border-violet-200 text-xs font-medium text-slate-800 hover:text-violet-900 transition-colors truncate"
            >
              {tpl.title}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Editors */}
      <div className={`grid grid-cols-1 gap-5 ${compareMode ? "xl:grid-cols-2" : ""}`}>
        {/* Editor A */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900">
              {compareMode ? "Prompt A — Baseline" : "Prompt Configuration"}
            </h2>
            <span className="text-xs text-slate-500">Gemini reasoning model</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">System Prompt</label>
            <textarea
              value={sysA}
              onChange={(e) => setSysA(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 p-3 text-sm outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">User Prompt</label>
            <textarea
              value={userA}
              onChange={(e) => setUserA(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 p-3 text-sm outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                <span>Style Temperature</span>
                <span className="font-mono tabular-nums text-violet-700">{tempA.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={tempA}
                onChange={(e) => setTempA(Number(e.target.value))}
                className="w-full accent-violet-700"
              />
              <div className="text-[11px] text-slate-400 mt-0.5">
                Steers factual vs creative tone
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Response Length</label>
              <select
                value={lenA}
                onChange={(e) => setLenA(e.target.value as "concise" | "balanced" | "detailed")}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white outline-none focus:border-violet-600"
              >
                <option value="concise">Concise (120–220 words)</option>
                <option value="balanced">Balanced (300–500 words)</option>
                <option value="detailed">Detailed (650–1000 words)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Reasoning Depth</label>
              <select
                value={thinkA}
                onChange={(e) => setThinkA(e.target.value as "low" | "medium" | "high")}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white outline-none focus:border-violet-600"
              >
                <option value="low">Low (Fast)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Deep)</option>
              </select>
            </div>
          </div>

          <p className="text-[11.5px] text-slate-500">
            Note: Modern Gemini reasoning models steer determinism through instruction framing and thinking level instead of raw sampling temperature.
          </p>
        </section>

        {/* Editor B */}
        {compareMode && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Prompt B — Variant
              </h2>
              <span className="text-xs text-slate-500">Side-by-side test</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">System Prompt</label>
              <textarea
                value={sysB}
                onChange={(e) => setSysB(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 p-3 text-sm outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">User Prompt</label>
              <textarea
                value={userB}
                onChange={(e) => setUserB(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 p-3 text-sm outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                  <span>Style Temperature</span>
                  <span className="font-mono tabular-nums text-blue-700">{tempB.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={tempB}
                  onChange={(e) => setTempB(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Response Length</label>
                <select
                  value={lenB}
                  onChange={(e) => setLenB(e.target.value as "concise" | "balanced" | "detailed")}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white outline-none focus:border-blue-600"
                >
                  <option value="concise">Concise (120–220 words)</option>
                  <option value="balanced">Balanced (300–500 words)</option>
                  <option value="detailed">Detailed (650–1000 words)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Reasoning Depth</label>
                <select
                  value={thinkB}
                  onChange={(e) => setThinkB(e.target.value as "low" | "medium" | "high")}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white outline-none focus:border-blue-600"
                >
                  <option value="low">Low (Fast)</option>
                  <option value="medium">Medium (Balanced)</option>
                  <option value="high">High (Deep)</option>
                </select>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Outputs */}
      {(resA || resB || running) && (
        <div className={`grid grid-cols-1 gap-5 ${compareMode ? "xl:grid-cols-2" : ""}`}>
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-display font-semibold text-slate-900">
                  {compareMode ? "Output A" : "Generated Output"}
                </h3>
                {resA && (
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {resA.approxWords} words · {resA.latencyMs} ms · Depth: {resA.appliedConfig.thinkingLevel}
                  </div>
                )}
              </div>
              {resA && (
                <button
                  onClick={() => handleCopy("a", resA.output)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {copiedSlot === "a" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSlot === "a" ? "Copied" : "Copy"}
                </button>
              )}
            </div>
            {running && !resA ? (
              <div className="text-sm text-slate-500 py-8 text-center">Executing prompt via Gemini...</div>
            ) : resA ? (
              <MarkdownRenderer content={resA.output} />
            ) : null}
          </section>

          {compareMode && (
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-display font-semibold text-slate-900">Output B</h3>
                  {resB && (
                    <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {resB.approxWords} words · {resB.latencyMs} ms · Depth: {resB.appliedConfig.thinkingLevel}
                    </div>
                  )}
                </div>
                {resB && (
                  <button
                    onClick={() => handleCopy("b", resB.output)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    {copiedSlot === "b" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedSlot === "b" ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
              {running && !resB ? (
                <div className="text-sm text-slate-500 py-8 text-center">Executing variant prompt via Gemini...</div>
              ) : resB ? (
                <MarkdownRenderer content={resB.output} />
              ) : null}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
