import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Eraser,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import type { AssistantMode, ChatMessage, Conversation } from "../types";
import { apiJson, copyToClipboard, formatRelativeTime, formatTimestamp, readSseStream } from "../utils/api";
import { MarkdownRenderer } from "./MarkdownRenderer";

const MODES: Array<{ id: AssistantMode; label: string; desc: string; starter: string }> = [
  {
    id: "general",
    label: "General Assistant",
    desc: "Everyday productivity, drafting, synthesis, and planning.",
    starter: "Draft a concise project status update for our Q4 launch review.",
  },
  {
    id: "study",
    label: "Study Assistant",
    desc: "Step-by-step explanations, analogies, and self-check questions.",
    starter: "Explain cosine similarity in embeddings using a simple analogy and 2 quiz questions.",
  },
  {
    id: "coding",
    label: "Coding Assistant",
    desc: "Typed code generation, debugging help, and complexity analysis.",
    starter: "Write a TypeScript debounce function with proper types and cancellation support.",
  },
  {
    id: "research",
    label: "Research Assistant",
    desc: "Structured analyst briefs comparing methodologies and trade-offs.",
    starter: "Compare BM25 lexical search with dense vector embeddings for technical documentation.",
  },
  {
    id: "career",
    label: "Career Assistant",
    desc: "Interview preparation, resume bullet tightening, and roadmaps.",
    starter: "Give me 5 strong interview questions for an entry-level Generative AI Engineer role.",
  },
];

export function ChatView() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [mode, setMode] = useState<AssistantMode>("general");
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const activeConv = conversations.find((c) => c.id === activeId) ?? null;

  const loadConversations = async () => {
    setLoadingList(true);
    try {
      const data = await apiJson<{ conversations: Conversation[] }>("/api/conversations");
      setConversations(data.conversations);
      if (data.conversations.length > 0 && !activeId) {
        setActiveId(data.conversations[0].id);
        setMode(data.conversations[0].mode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conversation history.");
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, streamingText]);

  const handleNewChat = async () => {
    setError(null);
    try {
      const { conversation } = await apiJson<{ conversation: Conversation }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ mode, title: "New Conversation" }),
      });
      setConversations((prev) => [conversation, ...prev]);
      setActiveId(conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create conversation.");
    }
  };

  const handleDeleteConversation = async (id: string) => {
    setError(null);
    try {
      await apiJson(`/api/conversations/${id}`, { method: "DELETE" });
      const remaining = conversations.filter((c) => c.id !== id);
      setConversations(remaining);
      if (activeId === id) {
        setActiveId(remaining[0]?.id ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete conversation.");
    }
  };

  const handleClearConversation = async () => {
    if (!activeConv) return;
    setError(null);
    try {
      const { conversation } = await apiJson<{ conversation: Conversation }>(
        `/api/conversations/${activeConv.id}/clear`,
        { method: "POST" }
      );
      setConversations((prev) => prev.map((c) => (c.id === conversation.id ? conversation : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear messages.");
    }
  };

  const streamChat = async (text: string, regenerate = false) => {
    if (streaming) return;
    if (!regenerate && !text.trim()) return;

    setError(null);
    setStreaming(true);
    setStreamingText("");

    const tempUserMsg: ChatMessage | null = regenerate
      ? null
      : {
          id: `temp_${Date.now()}`,
          role: "user",
          content: text.trim(),
          timestamp: new Date().toISOString(),
        };

    let targetConvId = activeId;
    if (targetConvId && tempUserMsg) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? {
                ...c,
                mode,
                isDemo: false,
                messages: [...c.messages, tempUserMsg],
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
    } else if (targetConvId && regenerate) {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== targetConvId) return c;
          const msgs = [...c.messages];
          if (msgs[msgs.length - 1]?.role === "assistant") msgs.pop();
          return { ...c, messages: msgs };
        })
      );
    }

    if (!regenerate) setInput("");

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: targetConvId,
          message: text.trim(),
          mode,
          regenerate,
        }),
      });

      let accumulated = "";
      let receivedDone = false;
      await readSseStream(res, (event, payload) => {
        if (event === "conversation") {
          const nextId = String(payload.id || targetConvId);
          targetConvId = nextId;
          setActiveId(nextId);
          setConversations((prev) => {
            if (prev.some((c) => c.id === nextId)) return prev;
            const now = new Date().toISOString();
            const created: Conversation = {
              id: nextId,
              title: String(payload.title || text.trim().slice(0, 60) || "New Conversation"),
              mode: (payload.mode as AssistantMode) || mode,
              messages: tempUserMsg ? [tempUserMsg] : [],
              createdAt: now,
              updatedAt: now,
              isDemo: false,
            };
            return [created, ...prev];
          });
        } else if (event === "delta" && typeof payload.text === "string") {
          accumulated += payload.text;
          setStreamingText(accumulated);
        } else if (event === "done" && payload.conversation) {
          receivedDone = true;
          const updated = payload.conversation as Conversation;
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === updated.id);
            const next = exists ? prev.map((c) => (c.id === updated.id ? updated : c)) : [updated, ...prev];
            return next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          });
          setActiveId(updated.id);
          setStreamingText("");
        } else if (event === "error") {
          receivedDone = true;
          throw new Error(String(payload.error || "Unable to generate a Gemini response."));
        }
      });

      if (!receivedDone && !accumulated.trim()) {
        throw new Error("The response stream closed unexpectedly before completing. Please try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate response.");
      if (!regenerate && text.trim()) {
        setInput(text);
      }
      await loadConversations();
    } finally {
      setStreaming(false);
      setStreamingText("");
    }
  };

  const handleCopy = async (id: string, text: string) => {
    await copyToClipboard(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const currentModeInfo = MODES.find((m) => m.id === mode) ?? MODES[0];
  const lastAssistantExists =
    activeConv && activeConv.messages.length > 0 && activeConv.messages[activeConv.messages.length - 1].role === "assistant";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-120px)] min-h-[580px]">
      {/* Conversation Memory Sidebar */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden min-h-[180px] max-h-[300px] lg:max-h-none">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <h2 className="text-sm font-display font-semibold text-slate-900">Conversations</h2>
          <button
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingList ? (
            <div className="p-4 text-xs text-slate-400">Loading history...</div>
          ) : conversations.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 text-center">
              No saved conversations yet. Start typing to begin.
            </div>
          ) : (
            conversations.map((conv) => {
              const isSelected = conv.id === activeId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-start justify-between gap-1.5 p-2.5 rounded-lg transition-colors cursor-pointer ${
                    isSelected ? "bg-violet-50" : "hover:bg-slate-50"
                  }`}
                  onClick={() => {
                    setActiveId(conv.id);
                    setMode(conv.mode);
                    setError(null);
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[13px] font-medium truncate ${
                        isSelected ? "text-violet-900" : "text-slate-800"
                      }`}
                    >
                      {conv.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span className="capitalize">{conv.mode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{conv.isDemo ? "Sample Demo" : formatRelativeTime(conv.updatedAt)}</span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteConversation(conv.id);
                    }}
                    title="Delete conversation"
                    aria-label="Delete conversation"
                    className="p-1 text-slate-400 hover:text-red-600 rounded opacity-70 group-hover:opacity-100 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Panel */}
      <section className="lg:col-span-9 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        {/* Mode selector toolbar */}
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === m.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {m.label.replace(" Assistant", "")}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {lastAssistantExists && !streaming && (
              <button
                onClick={() => streamChat("", true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
            )}
            {activeConv && activeConv.messages.length > 0 && !streaming && (
              <button
                onClick={handleClearConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mx-4 mt-3 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="font-semibold underline shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {!activeConv || (activeConv.messages.length === 0 && !streaming) ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-violet-700 to-blue-600 text-white flex items-center justify-center font-display font-bold text-lg mb-4">
                N
              </div>
              <h2 className="text-lg font-display font-semibold text-slate-900">
                {currentModeInfo.label}
              </h2>
              <p className="text-sm text-slate-500 mt-1.5">{currentModeInfo.desc}</p>
              <button
                onClick={() => streamChat(currentModeInfo.starter)}
                className="mt-5 text-left w-full p-3.5 rounded-xl border border-slate-200 hover:border-violet-300 bg-slate-50 hover:bg-violet-50/40 transition-colors"
              >
                <div className="text-[11px] font-medium text-violet-700 mb-1">Try prompt</div>
                <div className="text-sm text-slate-800">{currentModeInfo.starter}</div>
              </button>
            </div>
          ) : (
            <>
              {activeConv.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 ${
                      msg.role === "user"
                        ? "bg-slate-900 text-white text-sm leading-relaxed"
                        : "bg-slate-50 border border-slate-200 text-slate-900 w-full sm:w-auto"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    ) : (
                      <MarkdownRenderer content={msg.content} />
                    )}
                  </div>
                  <div className="mt-1.5 px-1 flex items-center gap-2 text-[11px] text-slate-400">
                    <span>{msg.role === "user" ? "You" : msg.model || "Gemini"}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatTimestamp(msg.timestamp)}</span>
                    {msg.role === "assistant" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}

              {streaming && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[85%] rounded-xl px-4 py-3 bg-slate-50 border border-slate-200 text-slate-900">
                    {streamingText ? (
                      <MarkdownRenderer content={streamingText} />
                    ) : (
                      <div className="flex items-center gap-2 text-sm text-slate-500">
                        <span className="w-2 h-2 rounded-full bg-violet-600 animate-bounce" />
                        <span>Generating response...</span>
                      </div>
                    )}
                  </div>
                  <div className="mt-1.5 px-1 text-[11px] text-slate-400">Streaming from Gemini</div>
                </div>
              )}
              <div ref={scrollEndRef} />
            </>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            streamChat(input);
          }}
          className="p-4 border-t border-slate-100 bg-white"
        >
          <div className="flex items-end gap-2.5">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  streamChat(input);
                }
              }}
              rows={2}
              placeholder={`Message ${currentModeInfo.label}... (Enter to send, Shift+Enter for new line)`}
              disabled={streaming}
              className="flex-1 resize-none rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="h-11 px-4 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </div>
          <div className="mt-2 text-[11px] text-slate-400 flex items-center justify-between">
            <span>Multi-turn conversation memory persisted on server</span>
            <span>Mode: {currentModeInfo.label}</span>
          </div>
        </form>
      </section>
    </div>
  );
}
