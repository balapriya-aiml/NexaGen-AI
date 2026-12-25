import type { AgentRun, AgentStep, AgentType } from "../src/types.ts";
import { TEXT_MODEL, extractUrlCitations, getGeminiClient, withRetry } from "./gemini.ts";
import { createId, loadStore, saveStore } from "./store.ts";
import { CUSTOM_TOOL_DECLARATIONS, executeTool } from "./tools.ts";

const AGENT_CONFIGS: Record<
  AgentType,
  { name: string; systemInstruction: string; useGoogleSearch: boolean }
> = {
  research: {
    name: "Research Agent",
    useGoogleSearch: true,
    systemInstruction: `You are NexaGen AI's autonomous Research Agent.
Follow this disciplined lifecycle:
1. Understand the research objective clearly.
2. Gather verified current facts using Google Search and/or available tools (text_analyzer, get_current_datetime, calculator, task_planner).
3. Analyze and cross-check retrieved findings.
4. Produce a well-structured Markdown Research Report containing: Executive Summary, Key Findings, Analysis & Trade-offs, Actionable Recommendations, and Sources.`,
  },
  study: {
    name: "Study Assistant Agent",
    useGoogleSearch: false,
    systemInstruction: `You are NexaGen AI's autonomous Study Assistant Agent.
Follow this disciplined lifecycle:
1. Understand the learner's goals, subject, and timeframe.
2. Use the task_planner tool (and calculator/datetime when helpful) to structure a realistic, prioritized study plan.
3. Break subjects into digestible topics and milestones.
4. Deliver a clear Markdown guide containing: Learning Objective, Structured Study Plan Table, Core Topic Breakdown, and 5 Practice Questions with concise answer keys.`,
  },
  coding: {
    name: "Coding Agent",
    useGoogleSearch: false,
    systemInstruction: `You are NexaGen AI's autonomous Coding Agent.
Follow this disciplined lifecycle:
1. Understand the programming task, code snippet, or bug description.
2. Use text_analyzer or calculator if inspecting complexity, metrics, or numeric logic helps.
3. Generate clean, idiomatic, production-ready code with defensive edge-case handling.
4. Produce a clear Markdown response containing: Task Understanding, Solution Code, Step-by-Step Explanation, and Potential Pitfalls / Debugging Checklist.`,
  },
};

export async function runAutonomousAgent(
  agentType: AgentType,
  objective: string,
  maxToolIterations: number,
  onEvent: (event: string, data: unknown) => void
): Promise<AgentRun> {
  const config = AGENT_CONFIGS[agentType];
  if (!config) throw new Error(`Unknown agent type: ${agentType}`);

  const limit = Math.min(Math.max(1, Math.floor(maxToolIterations || 4)), 5);
  const store = loadStore();

  const run: AgentRun = {
    id: createId("agent"),
    agentType,
    objective: objective.trim(),
    status: "processing",
    steps: [],
    finalReport: "",
    sources: [],
    startedAt: new Date().toISOString(),
    isDemo: false,
  };

  store.agentRuns.unshift(run);
  if (store.agentRuns.length > 50) store.agentRuns = store.agentRuns.slice(0, 50);
  saveStore(store);

  const pushStep = (step: Omit<AgentStep, "id" | "timestamp">): AgentStep => {
    const full: AgentStep = {
      id: createId("astep"),
      timestamp: new Date().toISOString(),
      ...step,
    };
    run.steps.push(full);
    saveStore(store);
    onEvent("step", full);
    return full;
  };

  const updateStep = (stepId: string, patch: Partial<AgentStep>) => {
    const target = run.steps.find((s) => s.id === stepId);
    if (!target) return;
    Object.assign(target, patch);
    saveStore(store);
    onEvent("step_update", target);
  };

  onEvent("run_started", { id: run.id, agentType, objective: run.objective, status: run.status });

  try {
    const ai = getGeminiClient();
    const tools = config.useGoogleSearch
      ? [{ type: "google_search" as const }, ...CUSTOM_TOOL_DECLARATIONS]
      : [...CUSTOM_TOOL_DECLARATIONS];

    // Stage 1: Understand Task
    const understandStep = pushStep({
      stage: "understand",
      title: `Understand task (${config.name})`,
      detail: `Analyzing objective and preparing ${config.useGoogleSearch ? "Google Search + custom tools" : "custom function tools"} (max ${limit} tool turns).`,
      status: "processing",
    });

    const decideStep = pushStep({
      stage: "decide",
      title: "Decide action",
      detail: `Calling ${TEXT_MODEL} to determine optimal reasoning path and tool calls.`,
      status: "pending",
    });

    updateStep(understandStep.id, { status: "completed" });
    updateStep(decideStep.id, { status: "processing" });

    let interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction: config.systemInstruction,
        input: objective.trim(),
        tools,
      })
    );

    const sourcesMap = new Map<string, { title?: string; url: string }>();
    for (const s of extractUrlCitations(interaction.steps as unknown[])) {
      sourcesMap.set(s.url, s);
    }

    let iteration = 0;
    while (iteration < limit) {
      const steps = (interaction.steps ?? []) as Array<{
        type?: string;
        id?: string;
        name?: string;
        arguments?: Record<string, unknown>;
      }>;
      const functionCalls = steps.filter(
        (s) => s.type === "function_call" && typeof s.name === "string" && typeof s.id === "string"
      );

      if (functionCalls.length === 0) break;

      if (iteration === 0) {
        updateStep(decideStep.id, {
          status: "completed",
          detail: `Selected ${functionCalls.length} tool call${functionCalls.length > 1 ? "s" : ""}: ${functionCalls.map((c) => c.name).join(", ")}.`,
        });
      }

      const toolResultInputs: Array<{
        type: "function_result";
        call_id: string;
        name: string;
        result: string;
      }> = [];

      for (const call of functionCalls) {
        const callArgs = call.arguments && typeof call.arguments === "object" ? call.arguments : {};
        const toolStep = pushStep({
          stage: "tool",
          title: `Use tool: ${call.name}`,
          detail: `Executing ${call.name} with validated server-side arguments.`,
          status: "processing",
          toolName: call.name,
          toolArgs: callArgs,
        });

        const exec = executeTool(call.name!, callArgs, "agent");
        updateStep(toolStep.id, {
          status: exec.status,
          toolResult: exec.result,
          detail:
            exec.status === "completed"
              ? `Completed ${call.name} in ${exec.durationMs} ms.`
              : `Tool ${call.name} reported an error.`,
        });

        toolResultInputs.push({
          type: "function_result",
          call_id: call.id!,
          name: call.name!,
          result: JSON.stringify(exec.result),
        });
      }

      const processStep = pushStep({
        stage: "process",
        title: `Process tool results (Turn ${iteration + 1})`,
        detail: `Returning ${toolResultInputs.length} tool response${toolResultInputs.length > 1 ? "s" : ""} to ${TEXT_MODEL}.`,
        status: "processing",
      });

      interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          previous_interaction_id: interaction.id,
          system_instruction: config.systemInstruction,
          input: toolResultInputs,
          tools,
        })
      );

      for (const s of extractUrlCitations(interaction.steps as unknown[])) {
        sourcesMap.set(s.url, s);
      }

      updateStep(processStep.id, {
        status: "completed",
        detail: "Integrated tool outputs into reasoning state.",
      });

      iteration++;
    }

    if (decideStep.status === "processing") {
      updateStep(decideStep.id, {
        status: "completed",
        detail: config.useGoogleSearch
          ? "Completed web-grounded reasoning directly without extra custom tool calls."
          : "Answered directly based on structured domain reasoning.",
      });
    }

    const respondStep = pushStep({
      stage: "respond",
      title: "Generate final structured report",
      detail: "Formatting final output and attaching verified source citations.",
      status: "processing",
    });

    run.finalReport =
      interaction.output_text?.trim() ||
      "The agent reached its tool step limit before emitting final text. Please review the executed tool logs above or retry with a narrower objective.";
    run.sources = Array.from(sourcesMap.values());
    run.status = "completed";
    run.completedAt = new Date().toISOString();

    updateStep(respondStep.id, {
      status: "completed",
      detail: `Completed with ${run.sources.length} cited web source${run.sources.length === 1 ? "" : "s"}.`,
    });

    saveStore(store);
    onEvent("run_completed", run);
    return run;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Agent execution failed.";
    run.status = "failed";
    run.error = message;
    run.completedAt = new Date().toISOString();
    pushStep({
      stage: "respond",
      title: "Agent failed",
      detail: message,
      status: "failed",
    });
    saveStore(store);
    onEvent("run_failed", { id: run.id, error: message, run });
    throw err;
  }
}
