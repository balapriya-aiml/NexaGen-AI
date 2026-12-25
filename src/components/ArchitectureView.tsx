import { useState } from "react";
import { ArrowDown } from "lucide-react";

interface ArchLayer {
  id: string;
  title: string;
  subtitle: string;
  component: string;
  description: string;
  responsibilities: string[];
  accent: string;
}

const ARCH_LAYERS: ArchLayer[] = [
  {
    id: "ui-top",
    title: "User Interface",
    subtitle: "React · TypeScript · Tailwind CSS",
    component: "src/App.tsx & src/components/*",
    description:
      "Responsive SaaS workspace hosting Overview, AI Chat, Prompt Lab, Document RAG, Tools, Autonomous Agents, Workflows, Architecture, Docs, and Submission modules.",
    responsibilities: [
      "Consumes Server-Sent Events (SSE) for real-time streaming text and agent/workflow steps",
      "Renders sanitized Markdown with GFM tables and safe external links",
      "Zero client-side API keys or direct model SDK imports",
    ],
    accent: "border-violet-200 bg-violet-50/40",
  },
  {
    id: "backend",
    title: "Application Backend",
    subtitle: "Node.js · Express · Multer",
    component: "server.ts",
    description:
      "Central API gateway handling input validation, multipart PDF/DOCX/TXT uploads, SSE streaming orchestration, persistence, and error formatting.",
    responsibilities: [
      "Secures GEMINI_API_KEY exclusively in server-side process.env",
      "Enforces 15 MB upload caps and allowed file extension checks",
      "Exposes structured REST and SSE endpoints for every frontend module",
    ],
    accent: "border-slate-200 bg-white",
  },
  {
    id: "llm",
    title: "Gemini LLM Integration",
    subtitle: "@google/genai Interactions API",
    component: "server/gemini.ts",
    description:
      "Shared server-side Gemini client managing model invocation (gemini-helium), retry backoff, streaming deltas, and URL citation extraction.",
    responsibilities: [
      "Uses Interactions API (ai.interactions.create) with exponential retry on transient failures",
      "Extracts verified url_citation annotations from grounded Google Search responses",
      "Translates API status errors into clear user-facing diagnostics",
    ],
    accent: "border-blue-200 bg-blue-50/40",
  },
  {
    id: "prompt",
    title: "Prompt Engineering Layer",
    subtitle: "System Instructions · Templates · Thinking Level",
    component: "server.ts (/api/chat/stream, /api/prompt-lab/run)",
    description:
      "Controls persona modes (General, Study, Coding, Research, Career), length constraints, style guidance, and reasoning depth parameters.",
    responsibilities: [
      "Applies role-specific system instructions across chat and RAG routes",
      "Supports parallel Prompt A vs Prompt B comparison",
      "Enforces grounded citation policies to curb hallucinations",
    ],
    accent: "border-slate-200 bg-white",
  },
  {
    id: "agents",
    title: "Agent Orchestration",
    subtitle: "Research · Study · Coding Agents",
    component: "server/agents.ts & server/workflows.ts",
    description:
      "Drives multi-step autonomous execution following Understand → Decide → Use Tool → Process → Respond with configurable iteration caps.",
    responsibilities: [
      "Streams live step state transitions (pending, processing, completed, failed)",
      "Bounds sequential tool loops (max 5 turns) for predictable latency and safety",
      "Persists run traces and structured Markdown reports for history review",
    ],
    accent: "border-violet-200 bg-violet-50/40",
  },
  {
    id: "tools",
    title: "Tools and Function Calling",
    subtitle: "Calculator · Google Search · Text Analyzer · Planner · Clock",
    component: "server/tools.ts",
    description:
      "Declares typed JSON Schema tools to Gemini, validates incoming arguments strictly, executes real server logic, and returns function_result steps.",
    responsibilities: [
      "Safe recursive-descent math parser (no dynamic eval)",
      "Built-in Google Search grounding returning live clickable sources",
      "Logs every call with arguments, output, status, and duration",
    ],
    accent: "border-slate-200 bg-white",
  },
  {
    id: "rag",
    title: "RAG Pipeline",
    subtitle: "Semantic Retrieval & Grounded Synthesis",
    component: "server/rag.ts (retrieveRelevantChunks, queryDocumentsRag)",
    description:
      "Embeds user queries, ranks stored document passages by cosine similarity, constructs source-tagged context, and instructs Gemini to cite exact locations.",
    responsibilities: [
      "Supports optional per-document filtering and configurable Top-K retrieval",
      "Reports exact cosine similarity scores beside every retrieved chunk",
      "Explicitly informs users when information is unavailable in uploaded files",
    ],
    accent: "border-blue-200 bg-blue-50/40",
  },
  {
    id: "docs-emb",
    title: "Document Processing and Embeddings",
    subtitle: "unpdf · mammoth · gemini-embedding-2",
    component: "server/rag.ts (extractDocumentSections, generateEmbeddings)",
    description:
      "Extracts raw text from PDF, DOCX, TXT, and MD files while keeping page/section markers, splits with 850/140 overlap, and batches embedding calls.",
    responsibilities: [
      "Preserves PDF page labels and Markdown/DOCX section headings",
      "Prefers sentence-boundary breaks to keep semantic continuity",
      "Generates dense floating-point vectors via gemini-embedding-2",
    ],
    accent: "border-slate-200 bg-white",
  },
  {
    id: "vector-store",
    title: "Vector Storage",
    subtitle: "Persistent Server-Side Vector & State Store",
    component: "server/store.ts (data/nexagen_store.json)",
    description:
      "Atomically persists conversations, document metadata, chunk vectors, RAG queries, tool logs, agent runs, workflow runs, and submission checklist.",
    responsibilities: [
      "Supports exact cosine similarity scan over all stored embeddings",
      "Separates real user executions from sample demonstration records",
      "Atomic temp-file rename prevents partial writes on restart",
    ],
    accent: "border-slate-200 bg-white",
  },
  {
    id: "response-gen",
    title: "Response Generation",
    subtitle: "Grounded Markdown + Citations + Telemetry",
    component: "server.ts & SSE Stream Output",
    description:
      "Synthesizes final user-facing answers incorporating conversation history, retrieved passages, executed tool results, and verified web URLs.",
    responsibilities: [
      "Streams incremental token deltas to minimize time-to-first-token",
      "Attaches structured source citations and execution logs alongside text",
      "Persists final assistant messages into conversation memory",
    ],
    accent: "border-violet-200 bg-violet-50/40",
  },
  {
    id: "ui-return",
    title: "User Interface",
    subtitle: "Final Output Presentation & Feedback",
    component: "MarkdownRenderer · Inspectors · Charts",
    description:
      "Displays formatted answers, copy/regenerate actions, retrieved chunk citations, live workflow node statuses, and updated dashboard metrics.",
    responsibilities: [
      "Keeps static metadata scannable and accessible",
      "Surfaces clear error banners on API or upload failures",
      "Maintains single-click navigation back to dashboard analytics",
    ],
    accent: "border-blue-200 bg-blue-50/40",
  },
];

export function ArchitectureView() {
  const [selectedId, setSelectedId] = useState<string>(ARCH_LAYERS[0].id);
  const selected = ARCH_LAYERS.find((l) => l.id === selectedId) ?? ARCH_LAYERS[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
          System Architecture Diagram
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Interactive end-to-end architecture showing how user requests flow through NexaGen AI and return grounded results. Click any layer to inspect its role.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Vertical Flow Diagram */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="max-w-lg mx-auto">
            {ARCH_LAYERS.map((layer, idx) => {
              const isSelected = layer.id === selectedId;
              return (
                <div key={layer.id} className="flex flex-col items-center">
                  <button
                    onClick={() => setSelectedId(layer.id)}
                    className={`w-full text-left rounded-xl border px-4 py-3 transition-all ${
                      layer.accent
                    } ${
                      isSelected
                        ? "ring-2 ring-violet-600 border-violet-600 shadow-sm"
                        : "hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-display font-semibold text-slate-900">
                        {idx + 1}. {layer.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0 hidden sm:inline">
                        {layer.id === "ui-return" ? "Output" : idx === 0 ? "Input" : "Layer"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">{layer.subtitle}</div>
                  </button>
                  {idx < ARCH_LAYERS.length - 1 && (
                    <ArrowDown className="w-4 h-4 text-slate-400 my-1.5" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Inspector Panel */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 lg:sticky lg:top-24 space-y-4">
          <div>
            <div className="text-xs font-medium text-violet-700 mb-1">Selected Architecture Layer</div>
            <h2 className="text-xl font-display font-bold text-slate-900">{selected.title}</h2>
            <p className="text-xs text-slate-500 mt-1">{selected.subtitle}</p>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 mb-0.5">Primary Implementation</div>
            <div className="text-xs font-mono font-medium text-slate-900">{selected.component}</div>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{selected.description}</p>

          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">Key Responsibilities</h3>
            <ul className="space-y-2 text-xs text-slate-600 list-disc pl-4 leading-relaxed">
              {selected.responsibilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
