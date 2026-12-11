export type PageId =
  | 'dashboard'
  | 'workspace'
  | 'tracker'
  | 'tasks'
  | 'workflows'
  | 'approvals'
  | 'memory'
  | 'audit'
  | 'analytics';

export interface Profile {
  name: string;
  email: string;
  college: string;
  degree: string;
  department: string;
  graduation_year: number | null;
  cgpa: number | null;
  backlogs: number | null;
  skills: string[];
  technical_skills: string[];
  programming_languages: string[];
  certifications: string[];
  projects: string[];
  preferred_roles: string[];
  preferred_locations: string[];
}

export interface StageEntry {
  stage: 'OBSERVE' | 'ANALYZE' | 'PLAN' | 'VALIDATE' | 'EXECUTE' | 'VERIFY' | 'REMEMBER';
  status: 'done' | 'running' | 'failed' | 'pending' | 'waiting_approval' | 'blocked';
  summary: string;
  ts: string;
  duration_ms: number;
}

export interface ExtractedField {
  value: string | string[];
  evidence: string | null;
}

export interface Decision {
  verdict: 'eligible' | 'needs_verification' | 'not_eligible';
  checks: Array<{ check: string; ok: boolean | null; why: string }>;
  missing_skills: string[];
  missing_requirements: string[];
  missing_profile_fields?: string[];
  recommendations: string[];
}

export interface WorkflowState {
  filename?: string;
  doc_id?: string;
  uploaded_at?: string;
  text?: string;
  category?: string;
  stages?: StageEntry[];
  reasoning?: string[];
  notice?: Record<string, ExtractedField>;
  conflicts?: string[];
  missing_fields?: string[];
  deadline?: string | null;
  decision?: Decision;
  priority?: string;
  route?: string;
  tasks?: Array<{ tool: string; after: string | null; status: string; result?: string }>;
  email?: { to: string; subject: string; body: string };
  rejected_injections?: Array<{ line: number; content: string; reason: string }>;
}

export interface Workflow {
  id: string;
  user: string;
  status: string;
  step: number;
  pause: number;
  created: string;
  state: WorkflowState;
}

export interface WorkflowSummary {
  id: string;
  status: string;
  step: number;
  pause: number;
  created: string;
  filename: string;
  company: string;
  role: string;
  verdict: string;
  route: string;
  priority: string;
  deadline: string | null;
}

export interface DocumentItem {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  sha256: string;
  category: string;
  status: string;
  extracted_text: string;
  extracted_json: Record<string, ExtractedField>;
  ai_analysis: Record<string, unknown>;
  error_detail: string;
  wf_id: string | null;
  created: string;
  updated: string;
}

export interface ApplicationItem {
  id: string;
  wf: string | null;
  company: string;
  role: string;
  eligibility: string;
  deadline: string;
  salary: string;
  skills: string;
  priority: string;
  status: string;
  progress: number;
  notes: string;
  apply_link: string;
  contact_email: string;
  updated: string;
}

export interface TaskItem {
  id: string;
  wf: string | null;
  title: string;
  description: string;
  tool: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  deadline: string;
  status: 'pending' | 'in_progress' | 'done';
  result: string;
  created: string;
  updated: string;
}

export interface ApprovalItem {
  id: string;
  wf: string;
  action_name: string;
  requesting_agent: string;
  reason: string;
  risk_level: string;
  payload: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  created: string;
}

export interface MemoryItem {
  id: string;
  kind: 'preference' | 'learned_rule' | 'note' | 'application_history';
  key: string;
  value: string;
  source_wf: string;
  created: string;
  updated: string;
}

export interface FeedbackItem {
  id: string;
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
  execution_id: string;
  ts: string;
  agent: string;
  action_name: string;
  tool: string;
  permission_decision: string;
  status: string;
  detail: string;
}

export interface AnalyticsResponse {
  notices: number;
  total_documents: number;
  processed_documents: number;
  total_applications: number;
  by_status: Record<string, number>;
  tool_actions: number;
  tasks_total: number;
  tasks_completed: number;
  pending_tasks: number;
  overdue_tasks: number;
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
  recent_documents: Array<{ id: string; filename: string; file_type: string; category: string; status: string; wf_id: string; created: string }>;
  app_by_status: Record<string, number>;
  active_workflows: number;
}
