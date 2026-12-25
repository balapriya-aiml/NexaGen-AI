import type { WorkflowRun, WorkflowStep } from "../src/types.ts";
import { TEXT_MODEL, extractUrlCitations, getGeminiClient, withRetry } from "./gemini.ts";
import { retrieveRelevantChunks } from "./rag.ts";
import { createId, loadStore, saveStore } from "./store.ts";
import { CUSTOM_TOOL_DECLARATIONS, executeTool } from "./tools.ts";

export async function executeWorkflowPipeline(
  title: string,
  request: string,
  onEvent: (event: string, data: unknown) => void
): Promise<WorkflowRun> {
  const store = loadStore();

  const initialSteps: WorkflowStep[] = [
    { id: createId("wfs"), key: "request", label: "User Request", status: "pending", detail: "Waiting to receive input." },
    { id: createId("wfs"), key: "understand", label: "Understand Objective", status: "pending", detail: "Analyze request intent." },
    { id: createId("wfs"), key: "retrieve", label: "Retrieve Information", status: "pending", detail: "Query indexed RAG documents if available." },
    { id: createId("wfs"), key: "select", label: "Select Tools", status: "pending", detail: "Gemini chooses relevant tools." },
    { id: createId("wfs"), key: "execute", label: "Execute Tools", status: "pending", detail: "Run validated server tool calls." },
    { id: createId("wfs"), key: "process", label: "Process Results", status: "pending", detail: "Combine retrieved context & tool outputs." },
    { id: createId("wfs"), key: "respond", label: "Generate Final Answer", status: "pending", detail: "Synthesize structured completion summary." },
  ];

  const wf: WorkflowRun = {
    id: createId("wf"),
    title: title.trim() || "Automated AI Workflow",
    request: request.trim(),
    status: "processing",
    steps: initialSteps,
    summary: "",
    toolCalls: [],
    retrievedSources: [],
    startedAt: new Date().toISOString(),
    isDemo: false,
  };

  store.workflows.unshift(wf);
  if (store.workflows.length > 50) store.workflows = store.workflows.slice(0, 50);
  saveStore(store);

  const setStep = (key: WorkflowStep["key"], patch: Partial<WorkflowStep>) => {
    const step = wf.steps.find((s) => s.key === key);
    if (!step) return;
    Object.assign(step, patch);
    saveStore(store);
    onEvent("workflow_update", wf);
  };

  onEvent("workflow_started", wf);

  try {
    // 1. User Request
    setStep("request", {
      status: "completed",
      detail: `Captured request (${request.trim().length} characters).`,
      durationMs: 5,
    });

    // 2. Understand Objective
    const tUnderstand = Date.now();
    setStep("understand", { status: "processing", detail: "Analyzing task scope and required steps with Gemini..." });
    const ai = getGeminiClient();

    const planInteraction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          "You decompose user workflow objectives into a concise JSON object with fields: objectiveSummary (string), keySubtasks (array of 3 short strings), needsWebSearch (boolean).",
        input: request.trim(),
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              objectiveSummary: { type: "string" },
              keySubtasks: { type: "array", items: { type: "string" } },
              needsWebSearch: { type: "boolean" },
            },
            required: ["objectiveSummary", "keySubtasks", "needsWebSearch"],
          },
        },
      })
    );

    let parsedPlan: { objectiveSummary: string; keySubtasks: string[]; needsWebSearch: boolean } = {
      objectiveSummary: request.trim(),
      keySubtasks: ["Analyze requirements", "Run relevant tools", "Summarize findings"],
      needsWebSearch: false,
    };
    try {
      parsedPlan = JSON.parse(planInteraction.output_text || "{}");
    } catch {
      // Fallback already populated
    }

    setStep("understand", {
      status: "completed",
      detail: parsedPlan.objectiveSummary || "Objective decomposed into actionable subtasks.",
      durationMs: Date.now() - tUnderstand,
      output: parsedPlan,
    });

    // 3. Retrieve Information (Real RAG vector search if indexed docs exist)
    const tRetrieve = Date.now();
    setStep("retrieve", { status: "processing", detail: "Searching persistent vector store for relevant context..." });
    let ragContext = "";
    const indexedDocs = store.documents.filter((d) => d.status === "indexed");

    if (indexedDocs.length > 0) {
      const hits = await retrieveRelevantChunks(request.trim(), 3);
      wf.retrievedSources = [...new Set(hits.map((h) => `${h.documentName} (${h.pageOrSection})`))];
      ragContext = hits
        .map((h, i) => `[Doc ${i + 1}: ${h.documentName}, ${h.pageOrSection}, score=${h.score.toFixed(3)}]\n${h.text}`)
        .join("\n\n");
      setStep("retrieve", {
        status: "completed",
        detail: `Retrieved ${hits.length} passage${hits.length === 1 ? "" : "s"} from ${indexedDocs.length} indexed document${indexedDocs.length === 1 ? "" : "s"}.`,
        durationMs: Date.now() - tRetrieve,
        output: hits.map((h) => ({ doc: h.documentName, section: h.pageOrSection, score: h.score })),
      });
    } else {
      setStep("retrieve", {
        status: "completed",
        detail: "No indexed RAG documents uploaded yet; proceeding with Gemini + tool execution.",
        durationMs: Date.now() - tRetrieve,
      });
    }

    // 4. Select Tools
    const tSelect = Date.now();
    setStep("select", { status: "processing", detail: "Evaluating which function tools match this objective..." });

    const tools = parsedPlan.needsWebSearch
      ? [{ type: "google_search" as const }, ...CUSTOM_TOOL_DECLARATIONS]
      : [...CUSTOM_TOOL_DECLARATIONS];

    const composedInput = [
      `Workflow Request: ${request.trim()}`,
      `Identified Subtasks: ${(parsedPlan.keySubtasks || []).join(" | ")}`,
      ragContext ? `\nRetrieved Document Context:\n${ragContext}` : "",
      "\nUse any helpful tools (calculator, text_analyzer, task_planner, get_current_datetime) to fulfill this workflow accurately, then provide a complete final Markdown answer.",
    ]
      .filter(Boolean)
      .join("\n");

    const toolTurn1 = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          "You are NexaGen AI's workflow orchestration engine. Call appropriate tools whenever calculation, text analysis, task planning, or current date/time improves accuracy. Then synthesize a structured final Markdown response.",
        input: composedInput,
        tools,
      })
    );

    const pendingCalls = ((toolTurn1.steps ?? []) as Array<{
      type?: string;
      id?: string;
      name?: string;
      arguments?: Record<string, unknown>;
    }>).filter((s) => s.type === "function_call" && typeof s.name === "string" && typeof s.id === "string");

    setStep("select", {
      status: "completed",
      detail:
        pendingCalls.length > 0
          ? `Selected ${pendingCalls.length} tool${pendingCalls.length === 1 ? "" : "s"}: ${pendingCalls.map((c) => c.name).join(", ")}.`
          : parsedPlan.needsWebSearch
            ? "Selected built-in Google Search grounding."
            : "No external tool call required; direct synthesis selected.",
      durationMs: Date.now() - tSelect,
      output: pendingCalls.map((c) => ({ name: c.name, args: c.arguments })),
    });

    // 5. Execute Tools
    const tExec = Date.now();
    let finalInteraction = toolTurn1;

    if (pendingCalls.length > 0) {
      setStep("execute", { status: "processing", detail: `Executing ${pendingCalls.length} tool call(s)...` });
      const resultSteps = pendingCalls.map((call) => {
        const callArgs = call.arguments && typeof call.arguments === "object" ? call.arguments : {};
        const exec = executeTool(call.name!, callArgs, "workflow");
        wf.toolCalls.push({ toolName: call.name!, args: callArgs, result: exec.result });
        return {
          type: "function_result" as const,
          call_id: call.id!,
          name: call.name!,
          result: JSON.stringify(exec.result),
        };
      });

      setStep("execute", {
        status: "completed",
        detail: `Executed ${resultSteps.length} validated tool call${resultSteps.length === 1 ? "" : "s"}.`,
        durationMs: Date.now() - tExec,
        output: wf.toolCalls,
      });

      // 6. Process Results
      const tProc = Date.now();
      setStep("process", { status: "processing", detail: "Passing tool results back to Gemini for synthesis..." });
      finalInteraction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          previous_interaction_id: toolTurn1.id,
          system_instruction:
            "Combine all tool execution results and retrieved context into a clear, executive-ready Markdown completion summary. Cite any retrieved document names or web sources.",
          input: resultSteps,
          tools,
        })
      );
      setStep("process", {
        status: "completed",
        detail: "Processed tool responses and grounded findings.",
        durationMs: Date.now() - tProc,
      });
    } else {
      setStep("execute", {
        status: "completed",
        detail: "Skipped custom execution step (no custom function calls emitted).",
        durationMs: 2,
      });
      setStep("process", {
        status: "completed",
        detail: "Prepared retrieved context and model output.",
        durationMs: 2,
      });
    }

    // 7. Generate Final Answer
    const tResp = Date.now();
    const citations = extractUrlCitations(finalInteraction.steps as unknown[]);
    let finalText = finalInteraction.output_text?.trim() || "Workflow completed without text output.";
    if (citations.length > 0) {
      finalText += `\n\n### Web Sources\n${citations.map((c) => `- [${c.title || c.url}](${c.url})`).join("\n")}`;
    }

    wf.summary = finalText;
    wf.status = "completed";
    wf.completedAt = new Date().toISOString();

    setStep("respond", {
      status: "completed",
      detail: `Workflow completed successfully (${wf.toolCalls.length} tool call${wf.toolCalls.length === 1 ? "" : "s"}, ${wf.retrievedSources.length} doc source${wf.retrievedSources.length === 1 ? "" : "s"}).`,
      durationMs: Date.now() - tResp,
    });

    onEvent("workflow_completed", wf);
    return wf;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Workflow execution failed.";
    wf.status = "failed";
    wf.error = message;
    wf.completedAt = new Date().toISOString();
    const active = wf.steps.find((s) => s.status === "processing");
    if (active) {
      active.status = "failed";
      active.detail = message;
    }
    saveStore(store);
    onEvent("workflow_failed", { id: wf.id, error: message, workflow: wf });
    throw err;
  }
}
