import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AgentRun,
  Conversation,
  DashboardSnapshot,
  RagDocument,
  RagQueryRecord,
  SubmissionData,
  ToolLog,
  WorkflowRun,
} from "../src/types.ts";
import { EMBEDDING_MODEL, TEXT_MODEL, hasGeminiApiKey } from "./gemini.ts";

export interface StoredChunk {
  id: string;
  documentId: string;
  documentName: string;
  index: number;
  pageOrSection: string;
  text: string;
  embedding: number[];
}

export interface PersistentStore {
  conversations: Conversation[];
  documents: RagDocument[];
  chunks: StoredChunk[];
  ragQueries: RagQueryRecord[];
  toolLogs: ToolLog[];
  agentRuns: AgentRun[];
  workflows: WorkflowRun[];
  submission: SubmissionData;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "nexagen_store.json");

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function buildSeedStore(): PersistentStore {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();

  return {
    conversations: [
      {
        id: "demo_conv_welcome",
        title: "Sample: Transformer Attention Basics",
        mode: "research",
        isDemo: true,
        createdAt: hoursAgo(26),
        updatedAt: hoursAgo(26),
        messages: [
          {
            id: "demo_msg_1",
            role: "user",
            content: "Give a concise overview of why self-attention replaced recurrent layers in modern LLMs.",
            timestamp: hoursAgo(26),
          },
          {
            id: "demo_msg_2",
            role: "assistant",
            model: "Sample Demonstration",
            timestamp: hoursAgo(26),
            content:
              "**Self-attention** replaced RNN/LSTM layers primarily for three architectural advantages:\n\n1. **Parallel Computation**: All tokens in a sequence are processed simultaneously rather than sequentially step-by-step.\n2. **Direct Long-Range Dependencies**: Any two tokens connect in constant O(1) path length via Query-Key dot products.\n3. **Scalable Gradient Flow**: Residual connections plus layer normalization stabilize backpropagation across dozens of layers.\n\n*Note: This is a clearly labeled sample conversation. Start a new chat to generate live Google Gemini responses.*",
          },
        ],
      },
    ],
    documents: [],
    chunks: [],
    ragQueries: [],
    toolLogs: [],
    agentRuns: [
      {
        id: "demo_agent_run_1",
        agentType: "research",
        objective: "Sample Demo: Compare RAG chunking strategies (fixed-size vs semantic vs hierarchical)",
        status: "completed",
        isDemo: true,
        startedAt: hoursAgo(18),
        completedAt: hoursAgo(18),
        sources: [],
        steps: [
          {
            id: "demo_step_1",
            stage: "understand",
            title: "Understand objective",
            detail: "Identified comparative evaluation criteria: recall, context continuity, index cost, and citation accuracy.",
            status: "completed",
            timestamp: hoursAgo(18),
          },
          {
            id: "demo_step_2",
            stage: "respond",
            title: "Synthesize structured sample report",
            detail: "Prepared demonstration comparison table. Run any agent above for live Gemini + tool execution.",
            status: "completed",
            timestamp: hoursAgo(18),
          },
        ],
        finalReport:
          "### Sample Demonstration Output\n\n| Strategy | Recall | Boundary Integrity | Best Use Case |\n| --- | --- | --- | --- |\n| Fixed-size with overlap | Medium | Low–Medium | Fast prototyping on uniform logs |\n| Recursive paragraph/heading | High | High | Technical manuals, papers, reports |\n| Hierarchical parent-child | Very High | Very High | Long multi-chapter PDFs |\n\n*This is a pre-seeded sample record for preview purposes. Launch a live Research, Study, or Coding agent to execute real Gemini tool loops.*",
      },
    ],
    workflows: [
      {
        id: "demo_wf_1",
        title: "Sample Demo: Literature Review Pipeline",
        request: "Outline a 7-step automated workflow for synthesizing uploaded technical PDFs.",
        status: "completed",
        isDemo: true,
        startedAt: hoursAgo(14),
        completedAt: hoursAgo(14),
        toolCalls: [],
        retrievedSources: [],
        summary:
          "Sample demonstration pipeline showing all seven NexaGen AI execution stages. Click 'Run Sample Workflow' or enter a custom request to execute a live Gemini workflow.",
        steps: [
          { id: "dwf_1", key: "request", label: "User Request", status: "completed", detail: "Captured workflow objective." },
          { id: "dwf_2", key: "understand", label: "Understand Objective", status: "completed", detail: "Decomposed into sub-goals." },
          { id: "dwf_3", key: "retrieve", label: "Retrieve Information", status: "completed", detail: "Checked vector index for relevant context." },
          { id: "dwf_4", key: "select", label: "Select Tools", status: "completed", detail: "Matched tools to sub-tasks." },
          { id: "dwf_5", key: "execute", label: "Execute Tools", status: "completed", detail: "Ran validated tool calls." },
          { id: "dwf_6", key: "process", label: "Process Results", status: "completed", detail: "Merged context and tool outputs." },
          { id: "dwf_7", key: "respond", label: "Generate Final Answer", status: "completed", detail: "Produced structured markdown summary." },
        ],
      },
    ],
    submission: {
      githubUrl: "",
      liveUrl: "",
      demoVideoUrl: "",
      summary:
        "NexaGen AI is a full-stack Generative AI productivity and research platform built with React, TypeScript, Tailwind CSS, Node.js/Express, and Google Gemini. It demonstrates live LLM streaming chat with conversation memory, prompt engineering comparison, end-to-end Retrieval-Augmented Generation (PDF/TXT/DOCX extraction, chunking, gemini-embedding-2 vectors, cosine similarity search, grounded citations), autonomous multi-step AI agents, Gemini function calling with validated server tools, and visual workflow automation.",
      checklist: {
        overview: true,
        architecture: true,
        llmIntegration: true,
        promptLab: true,
        ragPipeline: true,
        toolCalling: true,
        aiAgents: true,
        workflows: true,
        readmeReady: true,
        testingComplete: false,
      },
      updatedAt: now.toISOString(),
    },
  };
}

let memoryStore: PersistentStore | null = null;

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): PersistentStore {
  if (memoryStore) return memoryStore;
  ensureDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw) as Partial<PersistentStore>;
      const seed = buildSeedStore();
      memoryStore = {
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : seed.conversations,
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
        ragQueries: Array.isArray(parsed.ragQueries) ? parsed.ragQueries : [],
        toolLogs: Array.isArray(parsed.toolLogs) ? parsed.toolLogs : [],
        agentRuns: Array.isArray(parsed.agentRuns) ? parsed.agentRuns : seed.agentRuns,
        workflows: Array.isArray(parsed.workflows) ? parsed.workflows : seed.workflows,
        submission: parsed.submission ? { ...seed.submission, ...parsed.submission } : seed.submission,
      };
      return memoryStore;
    } catch {
      // Corrupt store file: recreate clean seed store
      memoryStore = buildSeedStore();
      saveStore(memoryStore);
      return memoryStore;
    }
  }
  memoryStore = buildSeedStore();
  saveStore(memoryStore);
  return memoryStore;
}

export function saveStore(store?: PersistentStore): void {
  const target = store ?? memoryStore;
  if (!target) return;
  ensureDir();
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), "utf-8");
  fs.renameSync(tmpPath, STORE_PATH);
}

export function buildDashboardSnapshot(): DashboardSnapshot {
  const store = loadStore();

  const realConversations = store.conversations.filter((c) => !c.isDemo).length;
  const demoConversations = store.conversations.filter((c) => c.isDemo).length;
  const realAgentExecutions = store.agentRuns.filter((r) => !r.isDemo).length;
  const demoAgentExecutions = store.agentRuns.filter((r) => r.isDemo).length;
  const realWorkflows = store.workflows.filter((w) => !w.isDemo).length;
  const demoWorkflows = store.workflows.filter((w) => w.isDemo).length;

  // Build 7-day activity chart strictly from actual (non-demo) records
  const days: DashboardSnapshot["activityByDay"] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const isoDate = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    days.push({ date: isoDate, label, chats: 0, rag: 0, agents: 0, tools: 0 });
  }
  const dayMap = new Map(days.map((d) => [d.date, d]));

  for (const c of store.conversations) {
    if (c.isDemo) continue;
    for (const m of c.messages) {
      if (m.role !== "user") continue;
      const bucket = dayMap.get(m.timestamp.slice(0, 10));
      if (bucket) bucket.chats += 1;
    }
  }
  for (const q of store.ragQueries) {
    const bucket = dayMap.get(q.timestamp.slice(0, 10));
    if (bucket) bucket.rag += 1;
  }
  for (const r of store.agentRuns) {
    if (r.isDemo) continue;
    const bucket = dayMap.get(r.startedAt.slice(0, 10));
    if (bucket) bucket.agents += 1;
  }
  for (const t of store.toolLogs) {
    const bucket = dayMap.get(t.timestamp.slice(0, 10));
    if (bucket) bucket.tools += 1;
  }

  return {
    stats: {
      realConversations,
      demoConversations,
      documentsUploaded: store.documents.length,
      indexedChunks: store.chunks.length,
      ragQueries: store.ragQueries.length,
      realAgentExecutions,
      demoAgentExecutions,
      toolCalls: store.toolLogs.length,
      realWorkflows,
      demoWorkflows,
    },
    recentConversations: [...store.conversations]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5),
    recentDocuments: [...store.documents]
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .slice(0, 5),
    recentWorkflows: [...store.workflows]
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 5),
    recentAgentRuns: [...store.agentRuns]
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 5),
    recentToolLogs: [...store.toolLogs]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 8),
    activityByDay: days,
    modelInfo: {
      textModel: TEXT_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      hasApiKey: hasGeminiApiKey(),
    },
  };
}
