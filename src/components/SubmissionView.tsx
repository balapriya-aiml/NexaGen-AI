import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Layers, Save } from "lucide-react";
import type { NavSection, SubmissionData } from "../types";
import { apiJson, copyToClipboard, formatTimestamp, isSafeHttpUrl } from "../utils/api";

const CHECKLIST_LABELS: Array<{ key: keyof SubmissionData["checklist"]; label: string }> = [
  { key: "overview", label: "Project overview & workspace dashboard finalized" },
  { key: "architecture", label: "System architecture diagram reviewed" },
  { key: "llmIntegration", label: "Google Gemini streaming chat tested" },
  { key: "promptLab", label: "Prompt Engineering Lab templates & comparison verified" },
  { key: "ragPipeline", label: "PDF/DOCX/TXT RAG upload, embedding & citations tested" },
  { key: "toolCalling", label: "Function calling & Google Search grounding tested" },
  { key: "aiAgents", label: "Research, Study & Coding agents executed" },
  { key: "workflows", label: "7-stage workflow automation executed" },
  { key: "readmeReady", label: "README documentation copied / added to repository" },
  { key: "testingComplete", label: "End-to-end demo walkthrough recorded & verified" },
];

interface SubmissionViewProps {
  onNavigate: (section: NavSection) => void;
}

export function SubmissionView({ onNavigate }: SubmissionViewProps) {
  const [data, setData] = useState<SubmissionData | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiJson<{ submission: SubmissionData }>("/api/submission")
      .then((res) => setData(res.submission))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load submission data."));
  }, []);

  if (!data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
        {error || "Loading project submission tracker..."}
      </div>
    );
  }

  const completedCount = CHECKLIST_LABELS.filter((item) => data.checklist[item.key]).length;
  const pct = Math.round((completedCount / CHECKLIST_LABELS.length) * 100);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const res = await apiJson<{ submission: SubmissionData }>("/api/submission", {
        method: "PUT",
        body: JSON.stringify(data),
      });
      setData(res.submission);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save submission details.");
    } finally {
      setSaving(false);
    }
  };

  const toggleItem = (key: keyof SubmissionData["checklist"]) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            checklist: { ...prev.checklist, [key]: !prev.checklist[key] },
          }
        : prev
    );
  };

  const handleCopySummary = async () => {
    await copyToClipboard(data.summary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1600);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Final Project Submission
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track repository links, live deployment, demo video, deliverables checklist, and academic submission summary.
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto"
        >
          <Save className="w-4 h-4" />
          {saving ? "Saving..." : savedNotice ? "Saved" : "Save Changes"}
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Completion progress */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              Project Completion Status
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {completedCount} of {CHECKLIST_LABELS.length} deliverables completed · Updated{" "}
              {formatTimestamp(data.updatedAt)}
            </p>
          </div>
          <span className="text-2xl font-display font-bold text-violet-700 tabular-nums">{pct}%</span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-violet-700 to-blue-600 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Deliverable Links & Academic Summary */}
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Submission Links
            </h2>

            {[
              {
                label: "GitHub Repository URL",
                key: "githubUrl" as const,
                placeholder: "https://github.com/username/nexagen-ai",
              },
              {
                label: "Live Deployment URL",
                key: "liveUrl" as const,
                placeholder: "https://nexagen-ai.example.com",
              },
              {
                label: "Demo Video URL",
                key: "demoVideoUrl" as const,
                placeholder: "https://youtu.be/...",
              },
            ].map((field) => {
              const val = data[field.key];
              const valid = val && isSafeHttpUrl(val);
              return (
                <div key={field.key}>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700">{field.label}</label>
                    {valid && (
                      <a
                        href={val}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
                      >
                        Open link
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    value={val}
                    onChange={(e) => setData({ ...data, [field.key]: e.target.value })}
                    placeholder={field.placeholder}
                    className="w-full rounded-lg border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3.5 py-2 text-sm outline-none"
                  />
                </div>
              );
            })}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Academic Project Summary
              </h2>
              <button
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSummary ? "Copied" : "Copy"}
              </button>
            </div>
            <textarea
              value={data.summary}
              onChange={(e) => setData({ ...data, summary: e.target.value })}
              rows={6}
              className="w-full rounded-lg border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 p-3 text-sm leading-relaxed outline-none"
            />
          </section>
        </div>

        {/* Checklist & Architecture Link */}
        <div className="lg:col-span-5 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-display font-semibold text-slate-900 mb-3">
              Documentation & Readiness Checklist
            </h2>
            <div className="space-y-2.5">
              {CHECKLIST_LABELS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={data.checklist[item.key]}
                    onChange={() => toggleItem(item.key)}
                    className="mt-1 accent-violet-700 shrink-0"
                  />
                  <span className={data.checklist[item.key] ? "text-slate-900" : "text-slate-600"}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-2">
              <Layers className="w-4 h-4 text-violet-700" />
              <h2 className="text-sm font-display font-semibold text-slate-900">
                Architecture Diagram Deliverable
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Review the interactive 11-layer NexaGen AI system architecture diagram before presenting your project or recording the demo video.
            </p>
            <button
              onClick={() => onNavigate("architecture")}
              className="w-full py-2 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors"
            >
              Open Architecture Diagram
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
