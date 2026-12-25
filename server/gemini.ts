import { GoogleGenAI } from "@google/genai";

export const TEXT_MODEL = "gemini-helium";
export const FALLBACK_TEXT_MODEL = "gemini-3.5-flash-lite";
export const EMBEDDING_MODEL = "gemini-embedding-2";

const QUOTA_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes
const modelCooldownUntil = new Map<string, number>();

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Add your API key in Settings > Secrets to enable live Gemini responses."
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function getCandidateTextModels(): string[] {
  const now = Date.now();
  const candidates = [TEXT_MODEL, FALLBACK_TEXT_MODEL];
  const ready = candidates.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  return ready.length > 0 ? ready : [FALLBACK_TEXT_MODEL, TEXT_MODEL];
}

export function isQuotaOrRateLimitError(error: unknown): boolean {
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 429) return true;
  const raw = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return raw.includes("429") || raw.includes("rate limit") || raw.includes("resource_exhausted") || raw.includes("quota");
}

export function isModelUnavailableError(error: unknown): boolean {
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 404 || status === 503) return true;
  const raw = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return raw.includes("not_found") || raw.includes("unavailable") || raw.includes("overloaded");
}

export function markModelCooldown(model: string, error: unknown): void {
  if (!isQuotaOrRateLimitError(error)) return;
  const raw = error instanceof Error ? error.message.toLowerCase() : "";
  // Use a longer cooldown for daily quota exhaustion vs brief per-minute bursts
  const duration = raw.includes("per day") || raw.includes("quota") ? QUOTA_COOLDOWN_MS : 60_000;
  modelCooldownUntil.set(model, Date.now() + duration);
}

export function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (lower.includes("gemini_api_key is not configured")) {
    return { status: 503, message: raw };
  }
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      message: "Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (isQuotaOrRateLimitError(error)) {
    return {
      status: 429,
      message:
        raw.length > 0 && raw.length < 240
          ? `Gemini API rate limit reached: ${raw}`
          : "Gemini API rate limit or quota reached. Please wait a moment and try again, or check billing quota in Settings > Secrets.",
    };
  }
  if (lower.includes("not_found") || lower.includes("404")) {
    return {
      status: 404,
      message: `Requested Gemini model was not found: ${raw}`,
    };
  }
  if (lower.includes("abort") || lower.includes("timeout")) {
    return {
      status: 504,
      message: "Gemini request timed out. Please try again.",
    };
  }
  return { status: 500, message: raw || "Unexpected Gemini API error." };
}

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      const isTransient =
        msg.includes("503") ||
        msg.includes("timeout") ||
        msg.includes("econnreset") ||
        msg.includes("temporarily unavailable");
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delay = 600 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError;
}

export function extractUrlCitations(steps: unknown[] | undefined): Array<{ title?: string; url: string }> {
  const seen = new Set<string>();
  const out: Array<{ title?: string; url: string }> = [];
  if (!Array.isArray(steps)) return out;

  for (const step of steps) {
    if (!step || typeof step !== "object") continue;
    const s = step as { type?: string; content?: Array<Record<string, unknown>> };
    if (s.type !== "model_output" || !Array.isArray(s.content)) continue;
    for (const block of s.content) {
      if (block?.type !== "text" || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations) {
        if (!ann || typeof ann !== "object") continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === "url_citation" && typeof a.url === "string" && /^https?:\/\//i.test(a.url)) {
          if (!seen.has(a.url)) {
            seen.add(a.url);
            out.push({ url: a.url, title: typeof a.title === "string" ? a.title : undefined });
          }
        }
      }
    }
  }
  return out;
}

export function extractThoughtText(steps: unknown[] | undefined): string[] {
  const thoughts: string[] = [];
  if (!Array.isArray(steps)) return thoughts;
  for (const step of steps) {
    if (!step || typeof step !== "object") continue;
    const s = step as { type?: string; summary?: Array<{ type?: string; text?: string }> };
    if (s.type === "thought" && Array.isArray(s.summary)) {
      const joined = s.summary
        .filter((c) => c?.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join(" ")
        .trim();
      if (joined) thoughts.push(joined);
    }
  }
  return thoughts;
}
