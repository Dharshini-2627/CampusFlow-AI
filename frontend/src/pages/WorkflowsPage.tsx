import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { WorkflowSummary } from '../types';
import { Badge, Card, EmptyState } from '../components/UI';

export function WorkflowsPage({
  onInspect,
  onToast,
}: {
  onInspect: (id: string) => void;
  onToast: (m: string, t?: 'info' | 'success' | 'error') => void;
}) {
  const [items, setItems] = useState<WorkflowSummary[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'paused' | 'completed' | 'failed'>('all');

  const load = async () => {
    setItems(await api<WorkflowSummary[]>('workflows'));
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, []);

  const filtered = items.filter((w) => {
    if (filter === 'active') return ['running', 'queued', 'interrupted', 'waiting_approval'].includes(w.status);
    if (filter === 'paused') return w.status === 'paused';
    if (filter === 'completed') return w.status === 'completed';
    if (filter === 'failed') return ['failed', 'cancelled'].includes(w.status);
    return true;
  });

  const act = async (id: string, action: string) => {
    try {
      await api(`workflows/${id}/${action}`, { method: 'POST' });
      onToast(`Workflow ${action} triggered`, 'success');
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-sm font-bold text-slate-900">Workflow Manager ({items.length})</h3>
        <div className="flex gap-1.5">
          {(['all', 'active', 'paused', 'completed', 'failed'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilter(t)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                filter === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {filtered.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 uppercase">
                <th className="py-2 text-left">ID / File</th>
                <th className="py-2 text-left">Company & Role</th>
                <th className="py-2 text-left">Status</th>
                <th className="py-2 text-left">Step</th>
                <th className="py-2 text-left">Route</th>
                <th className="py-2 text-right">Controls</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((w) => (
                <tr key={w.id} className="border-b border-slate-50">
                  <td className="py-2.5">
                    <code className="font-bold text-blue-700">{w.id}</code>
                    <div className="text-[11px] text-slate-400">{w.filename}</div>
                  </td>
                  <td className="py-2.5">
                    <div className="font-semibold text-slate-900">{w.company}</div>
                    <div className="text-slate-500">{w.role}</div>
                  </td>
                  <td className="py-2.5"><Badge status={w.status} /></td>
                  <td className="py-2.5">{w.step}</td>
                  <td className="py-2.5"><Badge status={w.route} /></td>
                  <td className="py-2.5 text-right space-x-1">
                    <button onClick={() => onInspect(w.id)} className="px-2 py-1 rounded bg-blue-50 text-blue-700 font-semibold">Inspect</button>
                    <button onClick={() => act(w.id, 'pause')} className="px-2 py-1 rounded border text-slate-700">Pause</button>
                    <button onClick={() => act(w.id, 'resume')} className="px-2 py-1 rounded border text-slate-700">Resume</button>
                    <button onClick={() => act(w.id, 'retry')} className="px-2 py-1 rounded border text-slate-700">Retry</button>
                    <button onClick={() => act(w.id, 'cancel')} className="px-2 py-1 rounded bg-rose-600 text-white font-semibold">Cancel</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No Workflows Match Filter" description="Upload a notice in Agent & Documents to run a workflow." />
      )}
    </Card>
  );
}
