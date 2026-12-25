export type NavSection =
  | 'dashboard'
  | 'chat'
  | 'prompt-lab'
  | 'rag'
  | 'tools'
  | 'agents'
  | 'workflows'
  | 'architecture'
  | 'docs'
  | 'submission';

export type AssistantMode = 'general' | 'study' | 'coding' | 'research' | 'career';

export type AgentType = 'research' | 'study' | 'coding';

export type ExecutionStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  sources?: Array<{ title?: string; url: string }>;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  mode: AssistantMode;
  messages: ChatMessage[];
  previousInteractionId?: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface RagDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  chunkCount: number;
  charCount: number;
  status: 'processing' | 'indexed' | 'failed';
  error?: string;
  uploadedAt: string;
  embeddingModel?: string;
  isDemo?: boolean;
}

export interface RetrievedChunk {
  id: string;
  documentId: string;
  documentName: string;
  index: number;
  pageOrSection: string;
  text: string;
  score: number;
}

export interface RagQueryRecord {
  id: string;
  question: string;
  answer: string;
  retrievedChunks: RetrievedChunk[];
  grounded: boolean;
  timestamp: string;
  documentFilterIds?: string[];
}

export interface ToolLog {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  status: 'completed' | 'failed';
  durationMs: number;
  source: 'tools-lab' | 'agent' | 'workflow';
  timestamp: string;
}

export interface AgentStep {
  id: string;
  stage: 'understand' | 'decide' | 'tool' | 'process' | 'respond';
  title: string;
  detail: string;
  status: ExecutionStatus;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  toolResult?: unknown;
  timestamp: string;
}

export interface AgentRun {
  id: string;
  agentType: AgentType;
  objective: string;
  status: ExecutionStatus;
  steps: AgentStep[];
  finalReport: string;
  sources: Array<{ title?: string; url: string }>;
  startedAt: string;
  completedAt?: string;
  error?: string;
  isDemo?: boolean;
}

export interface WorkflowStep {
  id: string;
  key: 'request' | 'understand' | 'retrieve' | 'select' | 'execute' | 'process' | 'respond';
  label: string;
  status: ExecutionStatus;
  detail: string;
  durationMs?: number;
  output?: unknown;
}

export interface WorkflowRun {
  id: string;
  title: string;
  request: string;
  status: ExecutionStatus;
  steps: WorkflowStep[];
  summary: string;
  toolCalls: Array<{ toolName: string; args: Record<string, unknown>; result: unknown }>;
  retrievedSources: string[];
  startedAt: string;
  completedAt?: string;
  error?: string;
  isDemo?: boolean;
}

export interface SubmissionData {
  githubUrl: string;
  liveUrl: string;
  demoVideoUrl: string;
  summary: string;
  checklist: {
    overview: boolean;
    architecture: boolean;
    llmIntegration: boolean;
    promptLab: boolean;
    ragPipeline: boolean;
    toolCalling: boolean;
    aiAgents: boolean;
    workflows: boolean;
    readmeReady: boolean;
    testingComplete: boolean;
  };
  updatedAt: string;
}

export interface DashboardSnapshot {
  stats: {
    realConversations: number;
    demoConversations: number;
    documentsUploaded: number;
    indexedChunks: number;
    ragQueries: number;
    realAgentExecutions: number;
    demoAgentExecutions: number;
    toolCalls: number;
    realWorkflows: number;
    demoWorkflows: number;
  };
  recentConversations: Conversation[];
  recentDocuments: RagDocument[];
  recentWorkflows: WorkflowRun[];
  recentAgentRuns: AgentRun[];
  recentToolLogs: ToolLog[];
  activityByDay: Array<{
    date: string;
    label: string;
    chats: number;
    rag: number;
    agents: number;
    tools: number;
  }>;
  modelInfo: {
    textModel: string;
    embeddingModel: string;
    hasApiKey: boolean;
  };
}
