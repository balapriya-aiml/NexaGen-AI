import { useState } from "react";
import { Menu } from "lucide-react";
import type { NavSection } from "./types";
import { Sidebar } from "./components/Sidebar";
import { DashboardView } from "./components/DashboardView";
import { ChatView } from "./components/ChatView";
import { PromptLabView } from "./components/PromptLabView";
import { RagView } from "./components/RagView";
import { ToolsView } from "./components/ToolsView";
import { AgentsView } from "./components/AgentsView";
import { WorkflowsView } from "./components/WorkflowsView";
import { ArchitectureView } from "./components/ArchitectureView";
import { DocumentationView } from "./components/DocumentationView";
import { SubmissionView } from "./components/SubmissionView";

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: "Overview",
  chat: "AI Chat Assistant",
  "prompt-lab": "Prompt Engineering Lab",
  rag: "Document Intelligence (RAG)",
  tools: "AI Tools & Function Calling",
  agents: "Autonomous AI Agents",
  workflows: "AI Workflow Automation",
  architecture: "System Architecture",
  docs: "Project Documentation",
  submission: "Final Project Submission",
};

export default function App() {
  const [active, setActive] = useState<NavSection>("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderView = () => {
    switch (active) {
      case "dashboard":
        return <DashboardView onNavigate={setActive} />;
      case "chat":
        return <ChatView />;
      case "prompt-lab":
        return <PromptLabView />;
      case "rag":
        return <RagView />;
      case "tools":
        return <ToolsView />;
      case "agents":
        return <AgentsView />;
      case "workflows":
        return <WorkflowsView />;
      case "architecture":
        return <ArchitectureView />;
      case "docs":
        return <DocumentationView />;
      case "submission":
        return <SubmissionView onNavigate={setActive} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        active={active}
        onSelect={setActive}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean compact top bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">NexaGen AI</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {SECTION_TITLES[active]}
              </span>
            </div>
          </div>

          <button
            onClick={() => setActive(active === "chat" ? "dashboard" : "chat")}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            {active === "chat" ? "Overview" : "Open Chat"}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {renderView()}
        </main>
      </div>
    </div>
  );
}
