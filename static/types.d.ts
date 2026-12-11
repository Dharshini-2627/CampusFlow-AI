export type WorkflowStatus =
  | "queued"
  | "running"
  | "paused"
  | "interrupted"
  | "waiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export interface Profile {
  name: string;
  degree: string;
  department: string;
  cgpa: number | null;
  backlogs: number | null;
  skills: string[];
}

export interface StageEntry {
  stage: "OBSERVE" | "ANALYZE" | "PLAN" | "VALIDATE" | "EXECUTE" | "VERIFY" | "REMEMBER";
  status: "done" | "running" | "failed" | "pending";
  summary: string;
  ts: string;
  duration_ms: number;
}

export interface ExtractedField {
  value: string | string[];
  evidence: string | null;
}

export interface EligibilityCheck {
  check: string;
  ok: boolean | null;
  why: string;
}

export interface Decision {
  verdict: "eligible" | "needs_verification" | "not_eligible";
  checks: EligibilityCheck[];
  missing_skills: string[];
  missing_requirements: string[];
  recommendations: string[];
}

export interface PlannedTask {
  tool: string;
  after: string | null;
  status: "pending" | "done";
  result?: string;
}

export interface WorkflowState {
  filename?: string;
  stages?: StageEntry[];
  reasoning?: string[];
  notice?: Record<string, ExtractedField>;
  conflicts?: string[];
  missing_fields?: string[];
  deadline?: string | null;
  profile?: Profile;
  decision?: Decision;
  priority?: "high" | "medium" | "normal";
  route?: string;
  tasks?: PlannedTask[];
  email?: { to: string; subject: string; body: string };
  rejected_injections?: Array<{ line: number; content: string; reason: string }>;
}

export interface Workflow {
  id: string;
  user: string;
  status: WorkflowStatus;
  step: number;
  pause: number;
  created: string;
  state: WorkflowState;
}

export interface ApplicationItem {
  id: string;
  user: string;
  wf: string;
  company: string;
  role: string;
  eligibility: string;
  deadline: string;
  salary: string;
  skills: string;
  priority: string;
  status: string;
  progress: number;
  updated: string;
}

export interface ApprovalItem {
  id: string;
  user: string;
  wf: string;
  payload: string;
  status: "pending" | "approved" | "rejected";
  created: string;
}

export interface MemoryItem {
  id: string;
  user: string;
  kind: "preference" | "learned_rule" | "note" | "application_history";
  key: string;
  value: string;
  source_wf: string;
  created: string;
  updated: string;
}

export interface FeedbackItem {
  id: string;
  user: string;
  wf: string;
  rating: number;
  category: string;
  comment: string;
  learned_rule: string;
  created: string;
}

export interface AuditEvent {
  id: number;
  user: string;
  wf: string;
  ts: string;
  agent: string;
  tool: string;
  status: string;
  detail: string;
}

export interface AnalyticsResponse {
  notices: number;
  by_status: Record<string, number>;
  tool_actions: number;
  tasks_completed: number;
  pending_approvals: number;
  blocked_injections: number;
  success_rate: number;
  estimated_minutes_saved: number;
  manual_minutes_baseline: number;
  agent_minutes_actual: number;
  assumption: string;
}

export interface DashboardResponse {
  stats: AnalyticsResponse;
  upcoming_deadlines: ApplicationItem[];
  recent_activity: AuditEvent[];
  active_workflows: number;
}
