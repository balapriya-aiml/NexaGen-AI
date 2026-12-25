import type { ToolLog } from "../src/types.ts";
import { createId, loadStore, saveStore } from "./store.ts";

// Safe recursive-descent math expression parser (zero eval / Function)
type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let dotSeen = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === "." && !dotSeen))) {
        if (input[i] === ".") dotSeen = true;
        numStr += input[i++];
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error(`Invalid number: ${numStr}`);
      tokens.push({ type: "number", value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = "";
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        id += input[i++];
      }
      tokens.push({ type: "ident", value: id.toLowerCase() });
      continue;
    }
    if ("+-*/%^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    throw new Error(`Unsupported character in expression: "${ch}"`);
  }
  return tokens;
}

export function safeEvaluateMath(expression: string): number {
  const trimmed = expression.trim();
  if (!trimmed || trimmed.length > 200) {
    throw new Error("Expression must be between 1 and 200 characters.");
  }
  const normalized = trimmed.replace(/×/g, "*").replace(/÷/g, "/").replace(/\*\*/g, "^");
  const tokens = tokenizeMath(normalized);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === "op" && ((peek() as { type: "op"; value: string }).value === "+" || (peek() as { type: "op"; value: string }).value === "-")) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (
      peek()?.type === "op" &&
      ["*", "/", "%"].includes((peek() as { type: "op"; value: string }).value)
    ) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parsePower();
      if ((op === "/" || op === "%") && right === 0) {
        throw new Error("Division by zero.");
      }
      if (op === "*") left *= right;
      else if (op === "/") left /= right;
      else left %= right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "^") {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "-") {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "+") {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of expression.");

    if (tok.type === "number") {
      consume();
      return tok.value;
    }
    if (tok.type === "lparen") {
      consume();
      const val = parseExpression();
      if (peek()?.type !== "rparen") throw new Error("Missing closing parenthesis.");
      consume();
      return val;
    }
    if (tok.type === "ident") {
      consume();
      if (tok.value === "pi") return Math.PI;
      if (tok.value === "e") return Math.E;
      if (peek()?.type !== "lparen") {
        throw new Error(`Unknown identifier: "${tok.value}"`);
      }
      consume(); // lparen
      const args: number[] = [];
      if (peek()?.type !== "rparen") {
        args.push(parseExpression());
        while (peek()?.type === "comma") {
          consume();
          args.push(parseExpression());
        }
      }
      if (peek()?.type !== "rparen") throw new Error(`Missing closing parenthesis for ${tok.value}().`);
      consume();

      switch (tok.value) {
        case "sqrt":
          if (args.length !== 1 || args[0] < 0) throw new Error("sqrt() expects 1 non-negative argument.");
          return Math.sqrt(args[0]);
        case "abs":
          if (args.length !== 1) throw new Error("abs() expects 1 argument.");
          return Math.abs(args[0]);
        case "round":
          if (args.length !== 1) throw new Error("round() expects 1 argument.");
          return Math.round(args[0]);
        case "floor":
          if (args.length !== 1) throw new Error("floor() expects 1 argument.");
          return Math.floor(args[0]);
        case "ceil":
          if (args.length !== 1) throw new Error("ceil() expects 1 argument.");
          return Math.ceil(args[0]);
        case "sin":
          if (args.length !== 1) throw new Error("sin() expects 1 argument (radians).");
          return Math.sin(args[0]);
        case "cos":
          if (args.length !== 1) throw new Error("cos() expects 1 argument (radians).");
          return Math.cos(args[0]);
        case "tan":
          if (args.length !== 1) throw new Error("tan() expects 1 argument (radians).");
          return Math.tan(args[0]);
        case "log":
          if (args.length !== 1 || args[0] <= 0) throw new Error("log() expects 1 positive argument (base 10).");
          return Math.log10(args[0]);
        case "ln":
          if (args.length !== 1 || args[0] <= 0) throw new Error("ln() expects 1 positive argument.");
          return Math.log(args[0]);
        case "pow":
          if (args.length !== 2) throw new Error("pow() expects 2 arguments.");
          return Math.pow(args[0], args[1]);
        case "min":
          if (args.length < 1) throw new Error("min() expects at least 1 argument.");
          return Math.min(...args);
        case "max":
          if (args.length < 1) throw new Error("max() expects at least 1 argument.");
          return Math.max(...args);
        default:
          throw new Error(`Unsupported function: ${tok.value}()`);
      }
    }
    throw new Error("Invalid syntax in expression.");
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error("Unexpected trailing tokens in expression.");
  }
  if (!Number.isFinite(result)) {
    throw new Error("Result is not a finite number.");
  }
  return Math.round(result * 1e10) / 1e10;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "what", "all", "can", "her", "him",
  "his", "its", "our", "out", "you", "your", "they", "their", "them", "been",
  "will", "would", "could", "should", "into", "more", "about", "which", "when",
  "where", "there", "then", "than", "also", "some", "such", "only", "over",
  "very", "just", "most", "much", "many", "each", "like", "make", "made",
]);

function analyzeText(text: string): Record<string, unknown> {
  const clean = text.trim();
  if (!clean) throw new Error("text must be a non-empty string.");
  const words = clean.match(/[A-Za-z0-9'-]+/g) ?? [];
  const sentences = clean.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const paragraphs = clean.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));
  const freq = new Map<string, number>();

  for (const w of words) {
    const low = w.toLowerCase();
    if (low.length < 4 || STOP_WORDS.has(low)) continue;
    freq.set(low, (freq.get(low) ?? 0) + 1);
  }
  const topKeywords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([keyword, count]) => ({ keyword, count }));

  const readingTimeMinutes = Math.max(0.2, Math.round((words.length / 220) * 10) / 10);
  const avgWordsPerSentence = sentences.length > 0 ? Math.round((words.length / sentences.length) * 10) / 10 : words.length;
  const lexicalDiversity = words.length > 0 ? Math.round((uniqueWords.size / words.length) * 100) / 100 : 0;

  // Extractive key sentence preview (first 2 informative sentences)
  const keySentences = sentences.slice(0, 2).map((s) => s.trim());

  return {
    characterCount: clean.length,
    wordCount: words.length,
    sentenceCount: sentences.length,
    paragraphCount: paragraphs.length,
    uniqueWordCount: uniqueWords.size,
    avgWordsPerSentence,
    lexicalDiversity,
    estimatedReadingTimeMinutes: readingTimeMinutes,
    topKeywords,
    extractiveSummary: keySentences.join(". ") + (keySentences.length > 0 ? "." : ""),
  };
}

function buildTaskPlan(goal: string, stepsInput: unknown, timeframe?: string): Record<string, unknown> {
  if (!goal.trim()) throw new Error("goal must be a non-empty string.");
  const rawSteps = Array.isArray(stepsInput)
    ? stepsInput.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];

  const steps = rawSteps.length > 0
    ? rawSteps.slice(0, 12).map((step, i) => ({
        order: i + 1,
        action: step.trim(),
        priority: i < 2 ? "high" : i < rawSteps.length - 1 ? "medium" : "normal",
        estimatedEffort: i < 2 ? "1–2 hrs" : "30–60 min",
      }))
    : [
        { order: 1, action: `Clarify scope and success criteria for: ${goal}`, priority: "high", estimatedEffort: "30 min" },
        { order: 2, action: "Research required inputs, tools, and dependencies", priority: "high", estimatedEffort: "1 hr" },
        { order: 3, action: "Execute core implementation or drafting milestones", priority: "medium", estimatedEffort: "2 hrs" },
        { order: 4, action: "Verify output quality and finalize deliverables", priority: "normal", estimatedEffort: "45 min" },
      ];

  return {
    goal: goal.trim(),
    timeframe: timeframe || "Flexible",
    totalSteps: steps.length,
    plan: steps,
    createdAt: new Date().toISOString(),
  };
}

function getCurrentDateTime(timezone?: string): Record<string, unknown> {
  const now = new Date();
  let tz = timezone?.trim() || "UTC";
  let formatted = "";
  try {
    formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(now);
  } catch {
    tz = "UTC";
    formatted = now.toUTCString();
  }
  return {
    iso: now.toISOString(),
    timezone: tz,
    formatted,
    unixTimestamp: Math.floor(now.getTime() / 1000),
  };
}

export const CUSTOM_TOOL_DECLARATIONS = [
  {
    type: "function" as const,
    name: "calculator",
    description:
      "Evaluate mathematical and scientific expressions safely (supports +, -, *, /, %, ^, parentheses, sqrt, abs, round, floor, ceil, sin, cos, tan, log, ln, pow, min, max, pi, e).",
    parameters: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The mathematical expression to calculate, e.g. '(1450 * 1.18) / 12' or 'sqrt(144) + pow(2, 5)'.",
        },
      },
      required: ["expression"],
    },
  },
  {
    type: "function" as const,
    name: "text_analyzer",
    description:
      "Analyze user-provided text to compute word count, sentence count, lexical diversity, reading time, top keywords, and an extractive summary preview.",
    parameters: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "The text passage to analyze.",
        },
      },
      required: ["text"],
    },
  },
  {
    type: "function" as const,
    name: "task_planner",
    description:
      "Break a large goal or project down into structured, prioritized, actionable sequential steps with effort estimates.",
    parameters: {
      type: "object",
      properties: {
        goal: {
          type: "string",
          description: "The high-level objective to break down.",
        },
        steps: {
          type: "array",
          items: { type: "string" },
          description: "Optional ordered list of concrete action items proposed for the goal.",
        },
        timeframe: {
          type: "string",
          description: "Optional target timeframe such as '1 week', '3 days', or 'Today'.",
        },
      },
      required: ["goal"],
    },
  },
  {
    type: "function" as const,
    name: "get_current_datetime",
    description:
      "Retrieve the current real server date, time, Unix timestamp, and formatted local string for a requested IANA timezone.",
    parameters: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description: "Optional IANA timezone such as 'UTC', 'America/New_York', 'Asia/Kolkata', or 'Europe/London'.",
        },
      },
    },
  },
];

export const TOOL_CATALOG_INFO = [
  {
    name: "calculator",
    title: "Calculator",
    description: "Safe recursive-descent evaluator for arithmetic, exponents, trig, logs, and constants.",
    samplePrompt: "Calculate compound interest on $12,500 at 6.5% annual rate for 8 years compounded monthly.",
  },
  {
    name: "google_search",
    title: "Web Research (Google Search)",
    description: "Built-in Gemini Google Search grounding returning live web sources and citation links.",
    samplePrompt: "What are the most recent breakthroughs in open-weight reasoning models and RAG benchmarks?",
  },
  {
    name: "text_analyzer",
    title: "Text Analyzer",
    description: "Computes readability metrics, lexical diversity, reading time, keywords, and extractive summary.",
    samplePrompt:
      "Analyze this text and summarize it: Retrieval-Augmented Generation combines dense vector search with large language models so answers stay grounded in verifiable source passages rather than relying strictly on parametric memory.",
  },
  {
    name: "task_planner",
    title: "Task Planner",
    description: "Breaks complex goals into prioritized, sequential, effort-estimated action milestones.",
    samplePrompt: "Plan a 2-week roadmap to build, test, and deploy a full-stack RAG capstone project.",
  },
  {
    name: "get_current_datetime",
    title: "Date and Time",
    description: "Returns accurate server UTC and IANA timezone-formatted dates and Unix timestamps.",
    samplePrompt: "What is the current date and time in UTC, America/New_York, and Asia/Kolkata?",
  },
];

export function executeTool(
  name: string,
  args: Record<string, unknown>,
  source: ToolLog["source"]
): { result: unknown; status: "completed" | "failed"; durationMs: number } {
  const start = Date.now();
  let status: "completed" | "failed" = "completed";
  let result: unknown;

  try {
    if (!args || typeof args !== "object") {
      throw new Error("Tool arguments must be a valid JSON object.");
    }
    switch (name) {
      case "calculator": {
        const expr = args.expression;
        if (typeof expr !== "string") throw new Error("expression must be a string.");
        const value = safeEvaluateMath(expr);
        result = { expression: expr, value };
        break;
      }
      case "text_analyzer": {
        const text = args.text;
        if (typeof text !== "string") throw new Error("text must be a string.");
        result = analyzeText(text);
        break;
      }
      case "task_planner": {
        const goal = args.goal;
        if (typeof goal !== "string") throw new Error("goal must be a string.");
        const tf = typeof args.timeframe === "string" ? args.timeframe : undefined;
        result = buildTaskPlan(goal, args.steps, tf);
        break;
      }
      case "get_current_datetime": {
        const tz = typeof args.timezone === "string" ? args.timezone : undefined;
        result = getCurrentDateTime(tz);
        break;
      }
      default:
        throw new Error(`Unknown tool requested: ${name}`);
    }
  } catch (err) {
    status = "failed";
    result = { error: err instanceof Error ? err.message : "Tool execution failed." };
  }

  const durationMs = Math.max(1, Date.now() - start);
  const store = loadStore();
  store.toolLogs.unshift({
    id: createId("tool"),
    toolName: name,
    args,
    result,
    status,
    durationMs,
    source,
    timestamp: new Date().toISOString(),
  });
  if (store.toolLogs.length > 200) store.toolLogs = store.toolLogs.slice(0, 200);
  saveStore(store);

  return { result, status, durationMs };
}
