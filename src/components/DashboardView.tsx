import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  FileSearch,
  GitBranch,
  MessageSquare,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardSnapshot, NavSection } from "../types";
import { apiJson, formatBytes, formatRelativeTime } from "../utils/api";

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
}

const AGENT_CARDS = [
  {
    type: "Research Agent",
    desc: "Plans research objectives, queries Google Search grounding, and drafts structured analytical reports.",
  },
  {
    type: "Study Assistant Agent",
    desc: "Turns learning goals into prioritized study timetables, topic breakdowns, and practice quizzes.",
  },
  {
    type: "Coding Agent",
    desc: "Generates clean typed code, explains algorithms step by step, and surfaces potential bugs.",
  },
];

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await apiJson<DashboardSnapshot>("/api/dashboard");
      setData(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl p-5" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700 flex items-center justify-between gap-4">
        <span>{error || "Unable to load workspace overview."}</span>
        <button
          onClick={load}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium whitespace-nowrap"
        >
          Retry
        </button>
      </div>
    );
  }

  const { stats } = data;
  const hasRealActivity = data.activityByDay.some(
    (d) => d.chats > 0 || d.rag > 0 || d.agents > 0 || d.tools > 0
  );

  const statItems = [
    {
      label: "Total Conversations",
      value: stats.realConversations,
      note:
        stats.demoConversations > 0
          ? `${stats.demoConversations} sample demo excluded`
          : "Live chat sessions",
      onClick: () => onNavigate("chat"),
    },
    {
      label: "Documents Uploaded",
      value: stats.documentsUploaded,
      note: `${stats.indexedChunks} indexed vector chunks`,
      onClick: () => onNavigate("rag"),
    },
    {
      label: "RAG Queries",
      value: stats.ragQueries,
      note: "Grounded document queries",
      onClick: () => onNavigate("rag"),
    },
    {
      label: "AI Agent Executions",
      value: stats.realAgentExecutions,
      note:
        stats.demoAgentExecutions > 0
          ? `${stats.demoAgentExecutions} sample demo excluded`
          : "Autonomous runs",
      onClick: () => onNavigate("agents"),
    },
    {
      label: "Tool Calls",
      value: stats.toolCalls,
      note: "Validated server executions",
      onClick: () => onNavigate("tools"),
    },
  ];

  const quickActions: Array<{
    label: string;
    desc: string;
    target: NavSection;
    icon: typeof MessageSquare;
  }> = [
    { label: "Start AI Chat", desc: "Multi-mode streaming chat", target: "chat", icon: MessageSquare },
    { label: "Compare Prompts", desc: "Prompt Lab A/B testing", target: "prompt-lab", icon: SlidersHorizontal },
    { label: "Upload Document", desc: "PDF, DOCX, or TXT RAG", target: "rag", icon: FileSearch },
    { label: "Run Tool Calling", desc: "Calc, Search, Planner", target: "tools", icon: Wrench },
    { label: "Launch Agent", desc: "Research, Study, Coding", target: "agents", icon: Bot },
    { label: "Run Workflow", desc: "7-stage automation", target: "workflows", icon: GitBranch },
  ];

  return (
    <div className="space-y-6">
      {/* Intro row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Workspace Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live metrics reflect actual executions stored on the server. Sample demonstration records are labeled explicitly.
          </p>
        </div>
        <button
          onClick={() => onNavigate("chat")}
          className="px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          New Chat Session
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {statItems.map((item) => (
          <button
            key={item.label}
            onClick={item.onClick}
            className="text-left bg-white border border-slate-200 hover:border-violet-300 rounded-xl p-5 transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">{item.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div>
              <div className="text-3xl font-display font-bold text-slate-900 tabular-nums">
                {item.value}
              </div>
              <div className="text-xs text-slate-500 mt-1">{item.note}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Quick Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-display font-semibold text-slate-900">Quick Actions</h2>
          <span className="text-xs text-slate-500">Jump directly into any module</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.label}
                onClick={() => onNavigate(qa.target)}
                className="text-left p-3.5 rounded-lg bg-slate-50 hover:bg-violet-50 border border-transparent hover:border-violet-200 transition-colors group"
              >
                <Icon className="w-4 h-4 text-violet-700 mb-2" />
                <div className="text-[13px] font-semibold text-slate-900 group-hover:text-violet-900 truncate">
                  {qa.label}
                </div>
                <div className="text-[11.5px] text-slate-500 mt-0.5 truncate">{qa.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Activity Chart + Available Agents */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                AI Activity Overview (Last 7 Days)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Counts live user messages, RAG queries, agent executions, and tool calls.
              </p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              Real workflows: {stats.realWorkflows}
            </span>
          </div>

          {hasRealActivity ? (
            <div className="flex-1 min-h-[250px] w-full">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.activityByDay} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="chats" name="Chat Turns" fill="#6d28d9" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="rag" name="RAG Queries" fill="#2563eb" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="agents" name="Agent Runs" fill="#0f172a" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="tools" name="Tool Calls" fill="#64748b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center px-6 py-8 bg-slate-50 rounded-lg border border-dashed border-slate-200">
              <p className="text-sm font-medium text-slate-800">No live executions recorded yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                This chart shows only real Gemini activity. Send a chat message, upload a document for RAG, or run a tool/agent to populate live analytics.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                <button
                  onClick={() => onNavigate("chat")}
                  className="px-4 py-2 rounded-lg bg-violet-700 text-white text-xs font-medium hover:bg-violet-800 transition-colors"
                >
                  Open AI Chat
                </button>
                <button
                  onClick={() => onNavigate("tools")}
                  className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors"
                >
                  Try Function Calling
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Available AI Agents
            </h2>
            <button
              onClick={() => onNavigate("agents")}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
            >
              Open studio
            </button>
          </div>
          <div className="space-y-4 flex-1">
            {AGENT_CARDS.map((agent, idx) => (
              <div
                key={agent.type}
                className={idx > 0 ? "pt-4 border-t border-slate-100" : ""}
              >
                <div className="text-sm font-semibold text-slate-900">{agent.type}</div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{agent.desc}</p>
              </div>
            ))}
          </div>
          <button
            onClick={() => onNavigate("agents")}
            className="mt-5 w-full py-2 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors"
          >
            Launch Autonomous Agent
          </button>
        </section>
      </div>

      {/* Bottom Three Tables/Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Conversations */}
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Recent Conversations
            </h2>
            <button
              onClick={() => onNavigate("chat")}
              className="text-xs font-medium text-blue-600 hover:text-blue-800"
            >
              View all
            </button>
          </div>
          {data.recentConversations.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No conversations yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentConversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => onNavigate("chat")}
                  className="w-full py-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-md transition-colors"
                >
                  <div className="text-sm font-medium text-slate-900 truncate">{c.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <span className="capitalize">{c.mode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{c.messages.length} msgs</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.isDemo ? "Sample Demo" : formatRelativeTime(c.updatedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recently Uploaded Documents */}
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Recent Documents
            </h2>
            <button
              onClick={() => onNavigate("rag")}
              className="text-xs font-medium text-blue-600 hover:text-blue-800"
            >
              Manage RAG
            </button>
          </div>
          {data.recentDocuments.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-xs text-slate-500">No documents indexed yet.</p>
              <button
                onClick={() => onNavigate("rag")}
                className="mt-2.5 text-xs font-medium text-violet-700 hover:text-violet-900 underline underline-offset-2"
              >
                Upload PDF, DOCX, or TXT
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentDocuments.map((d) => (
                <div key={d.id} className="py-3">
                  <div className="text-sm font-medium text-slate-900 truncate">{d.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <span className="tabular-nums">{d.chunkCount} chunks</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatBytes(d.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">
                      {d.isDemo ? "Sample" : d.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Workflow Executions */}
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Recent Workflows
            </h2>
            <button
              onClick={() => onNavigate("workflows")}
              className="text-xs font-medium text-blue-600 hover:text-blue-800"
            >
              Run pipeline
            </button>
          </div>
          {data.recentWorkflows.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No workflows executed yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentWorkflows.map((w) => (
                <button
                  key={w.id}
                  onClick={() => onNavigate("workflows")}
                  className="w-full py-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-md transition-colors"
                >
                  <div className="text-sm font-medium text-slate-900 truncate">{w.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                    <span className="capitalize">{w.status}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{w.toolCalls.length} tools</span>
                    <span aria-hidden="true">·</span>
                    <span>{w.isDemo ? "Sample Demo" : formatRelativeTime(w.startedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
