import React, { useEffect, useState } from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api/client';
import { AnalyticsResponse } from '../types';
import { Card, EmptyState } from '../components/UI';

const COLORS = ['#059669', '#d97706', '#2563eb', '#7c3aed', '#dc2626', '#64748b'];

export function AnalyticsPage() {
  const [stats, setStats] = useState<AnalyticsResponse | null>(null);

  useEffect(() => {
    api<AnalyticsResponse>('analytics').then(setStats);
  }, []);

  if (!stats) {
    return <EmptyState title="Loading Analytics" description="Calculating execution metrics from database..." />;
  }

  const compareData = [
    { name: 'Manual Process (Est.)', minutes: stats.manual_minutes_baseline },
    { name: 'CampusFlow AI', minutes: stats.agent_minutes_actual },
  ];

  const statusData = Object.entries(stats.by_status || {}).map(([name, value]) => ({
    name: name.replace(/_/g, ' '),
    value,
  }));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-[11px] font-bold uppercase text-slate-500">Estimated Time Saved</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.estimated_minutes_saved} min</div>
          <div className="text-xs text-slate-500 mt-0.5">{stats.assumption}</div>
        </Card>
        <Card>
          <div className="text-[11px] font-bold uppercase text-slate-500">Automation Success Rate</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.success_rate}%</div>
          <div className="text-xs text-slate-500 mt-0.5">Across {stats.notices} workflow(s)</div>
        </Card>
        <Card>
          <div className="text-[11px] font-bold uppercase text-slate-500">Tasks Completed</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.tasks_completed}</div>
          <div className="text-xs text-slate-500 mt-0.5">{stats.tool_actions} verified tool calls</div>
        </Card>
        <Card>
          <div className="text-[11px] font-bold uppercase text-slate-500">Safety Blocks</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.blocked_injections}</div>
          <div className="text-xs text-slate-500 mt-0.5">Prompt injections stopped</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="text-sm font-bold text-slate-900 mb-4">Before vs After Workflow Time (Minutes)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData} layout="vertical">
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="minutes" fill="#6d28d9" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-bold text-slate-900 mb-4">Workflow Outcomes</h3>
          {statusData.length ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {statusData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No Outcomes Yet" description="Run a workflow to see outcome distribution." />
          )}
        </Card>
      </div>
    </div>
  );
}
