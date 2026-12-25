import {
  Bot,
  BookOpen,
  ClipboardCheck,
  FileSearch,
  GitBranch,
  Layers,
  LayoutDashboard,
  MessageSquare,
  SlidersHorizontal,
  Wrench,
  X,
} from "lucide-react";
import type { ComponentType } from "react";
import type { NavSection } from "../types";

interface NavItem {
  id: NavSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Workspace",
    items: [
      { id: "dashboard", label: "Overview", icon: LayoutDashboard },
      { id: "chat", label: "AI Chat Assistant", icon: MessageSquare },
      { id: "prompt-lab", label: "Prompt Lab", icon: SlidersHorizontal },
    ],
  },
  {
    title: "Knowledge & Tools",
    items: [
      { id: "rag", label: "Document RAG", icon: FileSearch },
      { id: "tools", label: "Tools & Functions", icon: Wrench },
    ],
  },
  {
    title: "Automation",
    items: [
      { id: "agents", label: "AI Agents", icon: Bot },
      { id: "workflows", label: "Workflows", icon: GitBranch },
    ],
  },
  {
    title: "Project",
    items: [
      { id: "architecture", label: "Architecture", icon: Layers },
      { id: "docs", label: "Documentation", icon: BookOpen },
      { id: "submission", label: "Submission", icon: ClipboardCheck },
    ],
  },
];

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ active, onSelect, mobileOpen, onCloseMobile }: SidebarProps) {
  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64 select-none">
      {/* Brand header */}
      <div className="px-5 py-5 border-b border-slate-100 flex items-start justify-between gap-2">
        <div>
          <button
            onClick={() => {
              onSelect("dashboard");
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 rounded-md"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-700 to-blue-600 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              N
            </span>
            <span className="font-display font-bold text-[17px] tracking-tight text-slate-900 whitespace-nowrap">
              NexaGen AI
            </span>
          </button>
          <p className="text-[11px] text-slate-500 mt-2 leading-tight">
            Generate. Retrieve. Automate. Innovate.
          </p>
        </div>
        <button
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation sections */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelect(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap ${
                      isActive
                        ? "bg-violet-50 text-violet-800"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-violet-700" : "text-slate-400"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Subtle footer note */}
      <div className="px-5 py-3.5 border-t border-slate-100 text-[11.5px] text-slate-500">
        Powered by Google Gemini
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
