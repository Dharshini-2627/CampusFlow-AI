import React from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowUpRight, Clock, FileText, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { DashboardResponse, PageId } from '../types';
import { Badge, Card, EmptyState } from '../components/UI';

const COLORS = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#dc2626', '#64748b'];

export function DashboardPage({
  data,
  onNavigate,
}: {
  data: DashboardResponse | null;
  onNavigate: (p: PageId) => void;
}) {
  if (!data) {
    return <EmptyState title="Loading Dashboard" description="Fetching real-time metrics from SQLite..." />;
  }
  const s = data.stats;

  const statusData = Object.entries(s.by_status || {}).map(([name, value]) => ({
    name: name.replace(/_/g, ' '),
    value,
  }));

  const appData = Object.entries(data.app_by_status || {}).map(([name, value]) => ({
    name,
    value,
  }));

  const kpis: Array<{ label: string; value: string | number; sub: string; page: PageId }> = [
    { label: 'Total Documents', value: s.total_documents, sub: `${s.processed_documents} processed`, page: 'workspace' },
    { label: 'Active Workflows', value: data.active_workflows, sub: `${s.by_status.completed || 0} completed • ${s.by_status.failed || 0} failed`, page: 'workflows' },
    { label: 'Applications', value: s.total_applications, sub: `${data.upcoming_deadlines.length} upcoming deadlines`, page: 'tracker' },
    { label: 'Pending Tasks', value: s.pending_tasks, sub: `${s.tasks_completed} done • ${s.overdue_tasks} overdue`, page: 'tasks' },
    { label: 'Pending Approvals', value: s.pending_approvals, sub: 'Human-in-the-loop gate', page: 'approvals' },
    { label: 'Success Rate', value: `${s.success_rate}%`, sub: `${s.blocked_injections} injections blocked`, page: 'analytics' },
    { label: 'Est. Time Saved', value: `${s.estimated_minutes_saved} min`, sub: `${s.tool_actions} tool calls executed`, page: 'analytics' },
    { label: 'Audit Events', value: data.recent_activity.length, sub: 'Append-only execution log', page: 'audit' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <Card key={k.label} onClick={() => onNavigate(k.page)}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{k.label}</span>
              <ArrowUpRight className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">{k.value}</div>
            <div className="text-xs text-slate-500 mt-0.5">{k.sub}</div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Workflow Execution Status
            </h3>
            <button onClick={() => onNavigate('workflows')} className="text-xs font-semibold text-blue-600 hover:underline">
              Manage
            </button>
          </div>
          {statusData.length ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusData}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} fill="#2563eb" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No Workflows Yet" description="Upload a notice in Agent & Documents to start an autonomous run." />
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-violet-600" />
              Application Pipeline Breakdown
            </h3>
            <button onClick={() => onNavigate('tracker')} className="text-xs font-semibold text-blue-600 hover:underline">
              Open Tracker
            </button>
          </div>
          {appData.length ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={appData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={78} label>
                    {appData.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No Applications Tracked" description="Applications discovered by the agent or added manually appear here." />
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              Upcoming Deadlines
            </h3>
            <button onClick={() => onNavigate('tracker')} className="text-xs font-semibold text-blue-600 hover:underline">
              View All
            </button>
          </div>
          {data.upcoming_deadlines.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 uppercase">
                    <th className="py-2 text-left">Company</th>
                    <th className="py-2 text-left">Role</th>
                    <th className="py-2 text-left">Deadline</th>
                    <th className="py-2 text-left">Eligibility</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upcoming_deadlines.map((a) => (
                    <tr key={a.id} className="border-b border-slate-50">
                      <td className="py-2.5 font-semibold text-slate-900">{a.company}</td>
                      <td className="py-2.5 text-slate-600">{a.role}</td>
                      <td className="py-2.5 font-mono text-slate-700">{a.deadline}</td>
                      <td className="py-2.5"><Badge status={a.eligibility} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No Upcoming Deadlines" description="Notices with valid future deadlines appear here automatically." />
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              Recent Document Uploads
            </h3>
            <button onClick={() => onNavigate('workspace')} className="text-xs font-semibold text-blue-600 hover:underline">
              Upload More
            </button>
          </div>
          {data.recent_documents.length ? (
            <div className="space-y-2">
              {data.recent_documents.map((d) => (
                <div key={d.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{d.filename}</div>
                    <div className="text-[11px] text-slate-500">{d.category} • {d.created}</div>
                  </div>
                  <Badge status={d.status} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No Documents Uploaded" description="Upload a PDF, DOCX, or TXT placement notice to get started." />
          )}
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-700" />
            Recent Agent Activity
          </h3>
          <button onClick={() => onNavigate('audit')} className="text-xs font-semibold text-blue-600 hover:underline">
            Full Audit Log
          </button>
        </div>
        {data.recent_activity.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 uppercase">
                  <th className="py-2 text-left">Time</th>
                  <th className="py-2 text-left">Workflow</th>
                  <th className="py-2 text-left">Agent</th>
                  <th className="py-2 text-left">Tool</th>
                  <th className="py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_activity.map((r) => (
                  <tr key={r.id} className="border-b border-slate-50">
                    <td className="py-2 text-slate-500 whitespace-nowrap">{r.ts}</td>
                    <td className="py-2 font-mono">{r.wf}</td>
                    <td className="py-2 font-medium">{r.agent}</td>
                    <td className="py-2 font-mono">{r.tool}</td>
                    <td className="py-2"><Badge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No Activity Yet" description="Agent actions and safety checks are recorded here." />
        )}
      </Card>
    </div>
  );
}
