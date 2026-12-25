import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { copyToClipboard } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

const README_MARKDOWN = `# NexaGen AI — Intelligent Generative AI Assistant

> **Generate. Retrieve. Automate. Innovate.**

## 1. Project Overview
NexaGen AI is a full-stack Generative AI productivity and research platform powered by Google Gemini. It brings together streaming multi-turn LLM chat, structured prompt engineering experiments, document-grounded Retrieval-Augmented Generation (RAG), Gemini function calling, autonomous multi-step AI agents, and visual workflow automation inside a single SaaS workspace.

## 2. Problem Statement
Standalone chat interfaces often suffer from three limitations: hallucinated answers when asked about private documents, inability to perform deterministic calculations or live research, and poor transparency into multi-step reasoning. NexaGen AI addresses these gaps through grounded vector retrieval, validated server-side tool execution, and observable agent/workflow pipelines.

## 3. Objectives
- Integrate the official Google Gemini SDK (\`@google/genai\`) securely on the server side.
- Demonstrate measurable prompt engineering via editable system prompts, reasoning depth controls, and side-by-side output comparison.
- Build a genuine RAG pipeline supporting PDF, DOCX, TXT, and Markdown ingestion with dense vector embeddings and source citations.
- Enable autonomous tool selection and execution through Gemini function calling and Google Search grounding.
- Orchestrate Research, Study, and Coding AI agents with real-time execution tracking.
- Maintain persistent conversation memory, execution logs, and project submission documentation.

## 4. Technology Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons, ReactMarkdown
- **Backend**: Node.js, Express 4, Multer (file uploads), Server-Sent Events (SSE)
- **AI Platform**: Google Gemini Interactions API (\`gemini-helium\`), Embeddings (\`gemini-embedding-2\`), Google Search grounding
- **Document Processing**: \`unpdf\` (PDF page extraction), \`mammoth\` (DOCX extraction), sentence-aware recursive chunking
- **Persistence & Vector Store**: Atomic JSON persistent store (\`data/nexagen_store.json\`) with exact cosine similarity retrieval

## 5. System Architecture
\`\`\`
User Interface (React + TypeScript + Tailwind)
        ↓
Application Backend (Express + Validation + SSE)
        ↓
Gemini LLM Integration (@google/genai Interactions API)
        ↓
Prompt Engineering Layer (System Instructions + Modes + Depth)
        ↓
Agent Orchestration (Research, Study, Coding Agents)
        ↓
Tools and Function Calling (Calculator, Search, Text Analyzer, Planner, Clock)
        ↓
RAG Pipeline (Query Embedding + Cosine Similarity + Citations)
        ↓
Document Processing and Embeddings (PDF/DOCX/TXT -> Chunks -> gemini-embedding-2)
        ↓
Vector Storage (Persistent disk index)
        ↓
Response Generation (Streaming Markdown + Sources)
        ↓
User Interface
\`\`\`

## 6. LLM Integration
All model calls execute exclusively on the Express backend using \`GoogleGenAI\` initialized with \`process.env.GEMINI_API_KEY\`. Chat responses stream token-by-token over SSE (\`/api/chat/stream\`). Exponential backoff retry logic handles transient upstream errors cleanly, and real error messages are propagated to the interface.

## 7. Prompt Engineering
The Prompt Lab enables users to edit system instructions, user prompts, target response length, style temperature guidance, and reasoning depth (\`thinking_level\`). Six built-in templates accelerate experimentation, and **Compare A vs B** runs two prompt configurations concurrently to inspect stylistic and structural differences.

## 8. RAG Implementation
1. **Upload & Validation**: Accepts PDF, DOCX, TXT, and MD files up to 15 MB.
2. **Extraction**: Extracts text while preserving PDF page labels and section headers.
3. **Chunking**: Splits content into ~850-character overlapping chunks (140-character overlap) favoring sentence boundaries.
4. **Embedding**: Calls \`ai.models.embedContent\` with \`gemini-embedding-2\` in batches.
5. **Retrieval**: Embeds the user's question and ranks chunks using exact cosine similarity.
6. **Grounded Generation**: Injects top-K passages into Gemini with strict \`[Document Name, Location]\` citation rules and explicit fallback messaging when information is absent.

## 9. Tool Calling
Declared custom tools use lowercase JSON Schema types:
- \`calculator\`: Safe recursive-descent math expression evaluator (no \`eval\`).
- \`text_analyzer\`: Word/sentence metrics, lexical diversity, keywords, and extractive summary.
- \`task_planner\`: Breaks high-level goals into prioritized, effort-estimated steps.
- \`get_current_datetime\`: Returns accurate server UTC/IANA timezone timestamps.
- \`google_search\`: Built-in Gemini web grounding returning live clickable citation URLs.

## 10. AI Agent Workflow
Three specialized autonomous agents—**Research Agent**, **Study Assistant Agent**, and **Coding Agent**—execute:
\`Understand Task → Decide Action → Use Tool → Process Result → Respond\`
Real-time SSE events report \`pending\`, \`processing\`, \`completed\`, and \`failed\` states with bounded iteration limits (1–5 tool rounds).

## 11. Installation Instructions
\`\`\`bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Set GEMINI_API_KEY in .env

# 3. Run full-stack development server (port 3000)
npm run dev

# 4. Build frontend for production
npm run build
\`\`\`

## 12. Future Enhancements
- Replace JSON vector store with pgvector, Qdrant, or Pinecone for million-chunk scale.
- Add user authentication and multi-tenant workspace isolation.
- Incorporate hybrid BM25 + dense vector reranking for higher RAG recall.
- Add automated RAG evaluation suites (faithfulness, context precision, answer relevance).
- Export agent reports and workflow logs to PDF/DOCX.
`;

export function DocumentationView() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await copyToClipboard(README_MARKDOWN);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([README_MARKDOWN], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "NexaGen-AI-README.md";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Project Documentation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Submission-ready README covering overview, architecture, LLM integration, RAG, tool calling, agents, and installation.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-800 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied README" : "Copy README"}
          </button>
          <button
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-medium whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download README.md
          </button>
        </div>
      </div>

      <article className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 max-w-4xl">
        <MarkdownRenderer content={README_MARKDOWN} />
      </article>
    </div>
  );
}
