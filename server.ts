import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import type { AgentType, AssistantMode, ChatMessage, Conversation } from "./src/types.ts";
import {
  EMBEDDING_MODEL,
  TEXT_MODEL,
  extractUrlCitations,
  formatGeminiError,
  getCandidateTextModels,
  getGeminiClient,
  hasGeminiApiKey,
  isModelUnavailableError,
  isQuotaOrRateLimitError,
  markModelCooldown,
  withRetry,
} from "./server/gemini.ts";
import { buildDashboardSnapshot, createId, loadStore, saveStore } from "./server/store.ts";
import { CUSTOM_TOOL_DECLARATIONS, TOOL_CATALOG_INFO, executeTool } from "./server/tools.ts";
import {
  MAX_FILE_SIZE_BYTES,
  SAMPLE_RAG_DOCUMENT,
  ingestDocument,
  queryDocumentsRag,
  validateUploadFile,
} from "./server/rag.ts";
import { runAutonomousAgent } from "./server/agents.ts";
import { executeWorkflowPipeline } from "./server/workflows.ts";

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: "4mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

const MODE_PROMPTS: Record<AssistantMode, string> = {
  general:
    "You are NexaGen AI, a helpful, clear, and well-organized general productivity assistant. Format responses with clean Markdown headings, bullet lists, and concise explanations.",
  study:
    "You are NexaGen AI in Study Assistant mode. Explain concepts step by step from first principles, use helpful analogies, highlight key takeaways, and offer 2 quick self-check questions when appropriate.",
  coding:
    "You are NexaGen AI in Coding Assistant mode. Write clean, modern, well-typed code with clear comments, handle edge cases, explain key architectural decisions, and include example usage or complexity notes.",
  research:
    "You are NexaGen AI in Research Assistant mode. Structure answers rigorously like an analyst brief: distinguish established facts from open questions, compare viewpoints objectively, and suggest follow-up avenues.",
  career:
    "You are NexaGen AI in Career Assistant mode. Provide practical, tailored guidance on resumes, portfolios, technical interviews, system design prep, and career growth with concrete action items.",
};

function initSse(res: express.Response): (event: string, data: unknown) => void {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  return (event: string, data: unknown) => {
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
}

function buildNormalizedHistoryInput(messages: ChatMessage[]) {
  const normalized: Array<{ role: "user" | "assistant"; text: string }> = [];
  for (const msg of messages) {
    const text = (msg.content ?? "").trim();
    if (!text) continue;
    const role = msg.role === "assistant" ? "assistant" : "user";
    if (normalized.length === 0 && role === "assistant") {
      // Conversations sent to Gemini must begin with a user turn
      continue;
    }
    const last = normalized[normalized.length - 1];
    if (last && last.role === role) {
      // Merge consecutive same-role entries (e.g., retry after a failed turn)
      last.text = `${last.text}\n\n${text}`;
    } else {
      normalized.push({ role, text });
    }
  }
  return normalized.map((m) => ({
    type: m.role === "user" ? ("user_input" as const) : ("model_output" as const),
    content: [{ type: "text" as const, text: m.text }],
  }));
}

function extractTextFromInteraction(interaction: unknown): string {
  if (!interaction || typeof interaction !== "object") return "";
  const obj = interaction as {
    output_text?: unknown;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  if (typeof obj.output_text === "string" && obj.output_text.trim()) {
    return obj.output_text;
  }
  if (!Array.isArray(obj.steps)) return "";
  const parts: string[] = [];
  for (const step of obj.steps) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const block of step.content) {
      if (block?.type === "text" && typeof block.text === "string") {
        parts.push(block.text);
      }
    }
  }
  return parts.join("");
}

// ---------- Health & Dashboard ----------
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: hasGeminiApiKey(),
    textModel: TEXT_MODEL,
    embeddingModel: EMBEDDING_MODEL,
  });
});

app.get("/api/dashboard", (_req, res) => {
  res.json(buildDashboardSnapshot());
});

// ---------- Conversations & Streaming Chat ----------
app.get("/api/conversations", (_req, res) => {
  const store = loadStore();
  const sorted = [...store.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ conversations: sorted });
});

app.post("/api/conversations", (req, res) => {
  const mode = (MODE_PROMPTS[req.body?.mode as AssistantMode] ? req.body.mode : "general") as AssistantMode;
  const title = typeof req.body?.title === "string" && req.body.title.trim()
    ? req.body.title.trim().slice(0, 80)
    : "New Conversation";
  const now = new Date().toISOString();
  const conv: Conversation = {
    id: createId("conv"),
    title,
    mode,
    messages: [],
    createdAt: now,
    updatedAt: now,
    isDemo: false,
  };
  const store = loadStore();
  store.conversations.unshift(conv);
  saveStore(store);
  res.status(201).json({ conversation: conv });
});

app.delete("/api/conversations/:id", (req, res) => {
  const store = loadStore();
  const before = store.conversations.length;
  store.conversations = store.conversations.filter((c) => c.id !== req.params.id);
  if (store.conversations.length === before) {
    return res.status(404).json({ error: "Conversation not found." });
  }
  saveStore(store);
  res.json({ deleted: true });
});

app.post("/api/conversations/:id/clear", (req, res) => {
  const store = loadStore();
  const conv = store.conversations.find((c) => c.id === req.params.id);
  if (!conv) return res.status(404).json({ error: "Conversation not found." });
  conv.messages = [];
  conv.previousInteractionId = undefined;
  conv.updatedAt = new Date().toISOString();
  saveStore(store);
  res.json({ conversation: conv });
});

app.post("/api/chat/stream", async (req, res) => {
  const conversationId = typeof req.body?.conversationId === "string" ? req.body.conversationId : "";
  const messageText = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const requestedMode = (MODE_PROMPTS[req.body?.mode as AssistantMode] ? req.body.mode : "general") as AssistantMode;
  const regenerate = Boolean(req.body?.regenerate);

  if (!messageText && !regenerate) {
    return res.status(400).json({ error: "Message text is required." });
  }

  const store = loadStore();
  let conv = store.conversations.find((c) => c.id === conversationId);
  let createdNewConv = false;
  let pushedUserMsgId: string | null = null;
  let removedAssistantForRegen: ChatMessage | null = null;

  if (!conv) {
    const now = new Date().toISOString();
    conv = {
      id: createId("conv"),
      title: messageText.slice(0, 56) || "New Conversation",
      mode: requestedMode,
      messages: [],
      createdAt: now,
      updatedAt: now,
      isDemo: false,
    };
    store.conversations.unshift(conv);
    createdNewConv = true;
  } else {
    conv.mode = requestedMode;
    conv.isDemo = false; // User interacted with it, now real conversation
  }

  if (regenerate) {
    if (conv.messages.length > 0 && conv.messages[conv.messages.length - 1].role === "assistant") {
      removedAssistantForRegen = conv.messages.pop() ?? null;
    }
    conv.previousInteractionId = undefined;
  } else {
    const userMsg: ChatMessage = {
      id: createId("msg"),
      role: "user",
      content: messageText,
      timestamp: new Date().toISOString(),
    };
    conv.messages.push(userMsg);
    pushedUserMsgId = userMsg.id;
    if (conv.messages.length === 1 || conv.title === "New Conversation") {
      conv.title = messageText.slice(0, 60) + (messageText.length > 60 ? "..." : "");
    }
  }
  conv.updatedAt = new Date().toISOString();
  saveStore(store);

  const send = initSse(res);
  let clientClosed = false;
  const activeAbort = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      clientClosed = true;
      activeAbort.abort();
    }
  };
  res.on("close", onClose);

  send("conversation", { id: conv.id, title: conv.title, mode: conv.mode });

  const rollbackUnsentTurn = () => {
    if (createdNewConv && conv && conv.messages.length <= 1) {
      store.conversations = store.conversations.filter((c) => c.id !== conv!.id);
    } else if (conv) {
      if (pushedUserMsgId) {
        conv.messages = conv.messages.filter((m) => m.id !== pushedUserMsgId);
      }
      if (removedAssistantForRegen) {
        conv.messages.push(removedAssistantForRegen);
      }
    }
    saveStore(store);
  };

  try {
    const ai = getGeminiClient();
    const systemInstruction = MODE_PROMPTS[conv.mode];
    const historyInput = buildNormalizedHistoryInput(conv.messages);

    if (historyInput.length === 0) {
      throw new Error("Message text is required.");
    }

    const requestInput =
      historyInput.length === 1 ? historyInput[0].content[0].text : historyInput;
    const candidateModels = getCandidateTextModels();

    let fullText = "";
    let interactionId = "";
    let usedModel = candidateModels[0];
    let lastError: unknown = null;

    // 1. Primary path: SSE Streaming with fast model failover on quota/429
    for (const model of candidateModels) {
      if (clientClosed) break;
      const attemptController = new AbortController();
      const timer = setTimeout(() => attemptController.abort(), 45_000);
      const onParentAbort = () => attemptController.abort();
      activeAbort.signal.addEventListener("abort", onParentAbort, { once: true });

      try {
        usedModel = model;
        const stream = await ai.interactions.create(
          {
            model,
            system_instruction: systemInstruction,
            input: requestInput,
            stream: true,
            store: false,
          },
          { maxRetries: 0, signal: attemptController.signal }
        );

        let streamedForModel = "";
        for await (const event of stream) {
          if (clientClosed) break;
          if (
            (event.event_type === "interaction.created" ||
              event.event_type === "interaction.completed") &&
            event.interaction?.id
          ) {
            interactionId = event.interaction.id;
          }
          if (event.event_type === "step.delta") {
            const delta = event.delta as { type?: string; text?: string } | undefined;
            if (delta?.type === "text" && typeof delta.text === "string" && delta.text.length > 0) {
              streamedForModel += delta.text;
              fullText += delta.text;
              send("delta", { text: delta.text });
            }
          } else if (event.event_type === "interaction.completed" && !streamedForModel) {
            const completedText = extractTextFromInteraction(event.interaction);
            if (completedText.trim()) {
              streamedForModel = completedText;
              fullText = completedText;
              send("delta", { text: completedText });
            }
          }
        }

        if (clientClosed) {
          break;
        }
        if (fullText.trim()) {
          lastError = null;
          break;
        }
      } catch (err) {
        lastError = err;
        markModelCooldown(model, err);
        // Only try next model automatically if nothing was streamed to the client yet
        if (fullText.trim().length > 0) {
          break;
        }
        if (!isQuotaOrRateLimitError(err) && !isModelUnavailableError(err)) {
          // Non-quota streaming issue: stop stream loop and try non-streaming fallback below
          break;
        }
      } finally {
        clearTimeout(timer);
        activeAbort.signal.removeEventListener("abort", onParentAbort);
      }
    }

    // 2. Reliable non-streaming fallback when streaming fails or yields empty output
    if (!clientClosed && !fullText.trim()) {
      for (const model of getCandidateTextModels()) {
        if (clientClosed) break;
        const attemptController = new AbortController();
        const timer = setTimeout(() => attemptController.abort(), 45_000);
        const onParentAbort = () => attemptController.abort();
        activeAbort.signal.addEventListener("abort", onParentAbort, { once: true });

        try {
          usedModel = model;
          const interaction = await ai.interactions.create(
            {
              model,
              system_instruction: systemInstruction,
              input: requestInput,
              stream: false,
              store: false,
            },
            { maxRetries: 0, signal: attemptController.signal }
          );
          const text = extractTextFromInteraction(interaction).trim();
          if (text) {
            fullText = text;
            interactionId = interaction.id || interactionId;
            send("delta", { text });
            lastError = null;
            break;
          }
        } catch (err) {
          lastError = err;
          markModelCooldown(model, err);
        } finally {
          clearTimeout(timer);
          activeAbort.signal.removeEventListener("abort", onParentAbort);
        }
      }
    }

    if (clientClosed) {
      rollbackUnsentTurn();
      return;
    }

    if (!fullText.trim()) {
      if (lastError) throw lastError;
      throw new Error("Gemini returned an empty response. Please try again.");
    }

    const assistantMsg: ChatMessage = {
      id: createId("msg"),
      role: "assistant",
      content: fullText.trim(),
      timestamp: new Date().toISOString(),
      model: usedModel,
    };
    conv.messages.push(assistantMsg);
    conv.previousInteractionId = interactionId || undefined;
    conv.updatedAt = new Date().toISOString();
    saveStore(store);

    send("done", { message: assistantMsg, conversation: conv, model: usedModel });
    if (!res.writableEnded) res.end();
  } catch (err) {
    rollbackUnsentTurn();
    const formatted = formatGeminiError(err);
    send("error", { error: formatted.message, status: formatted.status });
    if (!res.writableEnded) res.end();
  } finally {
    res.off("close", onClose);
  }
});

// ---------- Prompt Engineering Lab ----------
app.post("/api/prompt-lab/run", async (req, res) => {
  const systemPrompt = typeof req.body?.systemPrompt === "string" ? req.body.systemPrompt.trim() : "";
  const userPrompt = typeof req.body?.userPrompt === "string" ? req.body.userPrompt.trim() : "";
  const lengthSetting = typeof req.body?.length === "string" ? req.body.length : "balanced";
  const creativity = Number.isFinite(Number(req.body?.temperature)) ? Number(req.body.temperature) : 0.7;
  const thinkingLevel =
    req.body?.thinkingLevel === "minimal" ||
    req.body?.thinkingLevel === "low" ||
    req.body?.thinkingLevel === "medium" ||
    req.body?.thinkingLevel === "high"
      ? req.body.thinkingLevel
      : undefined;

  if (!userPrompt) {
    return res.status(400).json({ error: "User prompt is required." });
  }

  const lengthGuidance: Record<string, string> = {
    concise: "Keep the response concise and crisp (around 120–220 words).",
    balanced: "Provide a balanced, thorough response (around 300–500 words).",
    detailed: "Provide an in-depth, comprehensive response (around 650–1000 words) with structured sections.",
  };

  // Map creativity slider cleanly to instruction steering (gemini-helium uses thinking_level instead of deprecated temperature param)
  const styleGuidance =
    creativity <= 0.3
      ? "Use a highly deterministic, factual, concise, and literal style."
      : creativity >= 0.8
        ? "Use an inventive, engaging, richly illustrative style with vivid examples and analogies."
        : "Use a balanced, clear, professional tone.";

  const combinedSystem = [
    systemPrompt || "You are NexaGen AI, an expert prompt engineering assistant.",
    lengthGuidance[lengthSetting] || lengthGuidance.balanced,
    styleGuidance,
  ].join("\n\n");

  const start = Date.now();
  try {
    const ai = getGeminiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction: combinedSystem,
        input: userPrompt,
        ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
        store: false,
      })
    );
    const output = interaction.output_text?.trim() || "";
    res.json({
      output,
      model: TEXT_MODEL,
      latencyMs: Date.now() - start,
      approxWords: output.split(/\s+/).filter(Boolean).length,
      appliedConfig: {
        length: lengthSetting,
        creativityGuidance: creativity,
        thinkingLevel: thinkingLevel || "default (high)",
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---------- Document Intelligence (RAG) ----------
app.get("/api/rag/documents", (_req, res) => {
  const store = loadStore();
  res.json({
    documents: [...store.documents].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    totalChunks: store.chunks.length,
    queries: store.ragQueries.slice(0, 25),
    embeddingModel: EMBEDDING_MODEL,
  });
});

app.post("/api/rag/upload", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: "No file uploaded." });
  }
  const validation = validateUploadFile(file.originalname, file.size);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  try {
    const doc = await ingestDocument(file.buffer, file.originalname, file.mimetype, false);
    res.status(201).json({ document: doc });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/rag/load-sample", async (_req, res) => {
  try {
    const buffer = Buffer.from(SAMPLE_RAG_DOCUMENT.content, "utf-8");
    const doc = await ingestDocument(buffer, SAMPLE_RAG_DOCUMENT.name, "text/markdown", true);
    res.status(201).json({ document: doc });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.delete("/api/rag/documents/:id", (req, res) => {
  const store = loadStore();
  const docId = req.params.id;
  const before = store.documents.length;
  store.documents = store.documents.filter((d) => d.id !== docId);
  if (store.documents.length === before) {
    return res.status(404).json({ error: "Document not found." });
  }
  store.chunks = store.chunks.filter((c) => c.documentId !== docId);
  saveStore(store);
  res.json({ deleted: true });
});

app.post("/api/rag/query", async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  const topK = Math.min(Math.max(1, Number(req.body?.topK) || 5), 10);
  const documentFilterIds = Array.isArray(req.body?.documentFilterIds)
    ? req.body.documentFilterIds.filter((id: unknown): id is string => typeof id === "string")
    : undefined;

  if (!question) {
    return res.status(400).json({ error: "Please enter a question to ask your documents." });
  }

  try {
    const record = await queryDocumentsRag(question, topK, documentFilterIds);
    res.json({ result: record });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---------- AI Tools & Function Calling ----------
app.get("/api/tools", (_req, res) => {
  const store = loadStore();
  res.json({
    catalog: TOOL_CATALOG_INFO,
    declarations: CUSTOM_TOOL_DECLARATIONS,
    logs: store.toolLogs.slice(0, 50),
  });
});

app.post("/api/tools/run", async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const enableSearch = req.body?.enableSearch !== false;

  if (!prompt) {
    return res.status(400).json({ error: "Please enter a request for the tool runner." });
  }

  try {
    const ai = getGeminiClient();
    const tools = enableSearch
      ? [{ type: "google_search" as const }, ...CUSTOM_TOOL_DECLARATIONS]
      : [...CUSTOM_TOOL_DECLARATIONS];

    const executedCalls: Array<{
      toolName: string;
      args: Record<string, unknown>;
      result: unknown;
      status: "completed" | "failed";
      durationMs: number;
    }> = [];

    let interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          "You are NexaGen AI's tool-calling assistant. Decide which declared tool(s) are needed to answer accurately (calculator, text_analyzer, task_planner, get_current_datetime, or google_search). Always invoke tools when relevant rather than estimating math or dates mentally.",
        input: prompt,
        tools,
      })
    );

    const sourcesMap = new Map<string, { title?: string; url: string }>();
    for (const s of extractUrlCitations(interaction.steps as unknown[])) {
      sourcesMap.set(s.url, s);
    }

    let rounds = 0;
    while (rounds < 3) {
      const pendingCalls = ((interaction.steps ?? []) as Array<{
        type?: string;
        id?: string;
        name?: string;
        arguments?: Record<string, unknown>;
      }>).filter((s) => s.type === "function_call" && typeof s.name === "string" && typeof s.id === "string");

      if (pendingCalls.length === 0) break;

      const resultSteps = pendingCalls.map((call) => {
        const callArgs = call.arguments && typeof call.arguments === "object" ? call.arguments : {};
        const exec = executeTool(call.name!, callArgs, "tools-lab");
        executedCalls.push({
          toolName: call.name!,
          args: callArgs,
          result: exec.result,
          status: exec.status,
          durationMs: exec.durationMs,
        });
        return {
          type: "function_result" as const,
          call_id: call.id!,
          name: call.name!,
          result: JSON.stringify(exec.result),
        };
      });

      interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          previous_interaction_id: interaction.id,
          system_instruction:
            "Present the verified tool results clearly in Markdown, highlighting exact values returned by the tools and citing any web URLs.",
          input: resultSteps,
          tools,
        })
      );

      for (const s of extractUrlCitations(interaction.steps as unknown[])) {
        sourcesMap.set(s.url, s);
      }
      rounds++;
    }

    res.json({
      answer: interaction.output_text?.trim() || "No final text generated.",
      executedCalls,
      sources: Array.from(sourcesMap.values()),
      usedGoogleSearch: sourcesMap.size > 0,
      model: TEXT_MODEL,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---------- Autonomous AI Agents ----------
app.get("/api/agents/runs", (_req, res) => {
  const store = loadStore();
  res.json({
    runs: [...store.agentRuns].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
  });
});

app.post("/api/agents/run", async (req, res) => {
  const agentType = req.body?.agentType as AgentType;
  const objective = typeof req.body?.objective === "string" ? req.body.objective.trim() : "";
  const maxSteps = Number(req.body?.maxSteps) || 4;

  if (!["research", "study", "coding"].includes(agentType)) {
    return res.status(400).json({ error: "Invalid agent type." });
  }
  if (!objective) {
    return res.status(400).json({ error: "Please enter an objective for the agent." });
  }

  const send = initSse(res);
  try {
    await runAutonomousAgent(agentType, objective, maxSteps, send);
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    send("error", { error: formatted.message });
    res.end();
  }
});

// ---------- Workflow Automation ----------
app.get("/api/workflows", (_req, res) => {
  const store = loadStore();
  res.json({
    workflows: [...store.workflows].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
  });
});

app.post("/api/workflows/run", async (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "Custom AI Workflow";
  const requestText = typeof req.body?.request === "string" ? req.body.request.trim() : "";
  if (!requestText) {
    return res.status(400).json({ error: "Please provide a workflow request." });
  }

  const send = initSse(res);
  try {
    await executeWorkflowPipeline(title, requestText, send);
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    send("error", { error: formatted.message });
    res.end();
  }
});

// ---------- Project Submission ----------
app.get("/api/submission", (_req, res) => {
  const store = loadStore();
  res.json({ submission: store.submission });
});

app.put("/api/submission", (req, res) => {
  const store = loadStore();
  const body = req.body ?? {};
  const validateUrl = (u: unknown) => {
    if (typeof u !== "string") return "";
    const trimmed = u.trim();
    if (!trimmed) return "";
    return /^https?:\/\//i.test(trimmed) ? trimmed : "";
  };

  store.submission = {
    githubUrl: typeof body.githubUrl === "string" ? (body.githubUrl.trim() === "" ? "" : validateUrl(body.githubUrl) || store.submission.githubUrl) : store.submission.githubUrl,
    liveUrl: typeof body.liveUrl === "string" ? (body.liveUrl.trim() === "" ? "" : validateUrl(body.liveUrl) || store.submission.liveUrl) : store.submission.liveUrl,
    demoVideoUrl: typeof body.demoVideoUrl === "string" ? (body.demoVideoUrl.trim() === "" ? "" : validateUrl(body.demoVideoUrl) || store.submission.demoVideoUrl) : store.submission.demoVideoUrl,
    summary: typeof body.summary === "string" ? body.summary.slice(0, 4000) : store.submission.summary,
    checklist: {
      ...store.submission.checklist,
      ...(body.checklist && typeof body.checklist === "object"
        ? Object.fromEntries(
            Object.entries(store.submission.checklist).map(([k, v]) => [
              k,
              typeof body.checklist[k] === "boolean" ? body.checklist[k] : v,
            ])
          )
        : {}),
    },
    updatedAt: new Date().toISOString(),
  };
  saveStore(store);
  res.json({ submission: store.submission });
});

// Handle multer upload errors cleanly
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "Uploaded file exceeds the 15 MB limit." });
  }
  if (err instanceof Error) {
    return res.status(500).json({ error: err.message });
  }
  next(err);
});

// ---------- Vite Middleware / Static Production Serve ----------
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(process.cwd(), "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NexaGen AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start NexaGen AI server:", err);
  process.exit(1);
});
