import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../api/client';
import { AuditEvent, Workflow } from '../types';
import { Badge, Card, EmptyState, Modal } from '../components/UI';

export function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [replay, setReplay] = useState<{ workflow: Workflow; events: AuditEvent[] } | null>(null);

  const load = async () => {
    const data = await api<AuditEvent[]>(
      `audit?search=${encodeURIComponent(search)}&status=${encodeURIComponent(statusFilter)}`
    );
    setEvents(data);
  };

  useEffect(() => {
    load();
  }, [search, statusFilter]);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-bold text-slate-900">Append-Only Audit Center ({events.length})</h3>
          <div className="flex gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agent, tool, detail..." className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none" />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
              <option value="">All Statuses</option>
              {['ok', 'rejected', 'failed', 'pending', 'approved'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        {events.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 uppercase">
                  <th className="py-2 text-left">Timestamp</th>
                  <th className="py-2 text-left">Workflow</th>
                  <th className="py-2 text-left">Agent</th>
                  <th className="py-2 text-left">Tool</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-left">Details</th>
                  <th className="py-2 text-right">Replay</th>
                </tr>
              </thead>
              <tbody>
                {events.slice(0, 150).map((r) => (
                  <tr key={r.id} className="border-b border-slate-50">
                    <td className="py-2 whitespace-nowrap text-slate-500">{r.ts}</td>
                    <td className="py-2 font-mono">{r.wf}</td>
                    <td className="py-2 font-medium">{r.agent}</td>
                    <td className="py-2 font-mono">{r.tool}</td>
                    <td className="py-2"><Badge status={r.status} /></td>
                    <td className="py-2 max-w-xs truncate text-slate-600" title={r.detail}>{r.detail}</td>
                    <td className="py-2 text-right">
                      {r.wf && r.wf !== '-' && (
                        <button
                          onClick={async () => setReplay(await api(`workflows/${r.wf}/replay`))}
                          className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 font-semibold text-slate-800"
                        >
                          Replay
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No Audit Records" description="All agent actions and safety decisions are logged here." />
        )}
      </Card>

      <Modal open={!!replay} onClose={() => setReplay(null)} title={`Workflow Replay: ${replay?.workflow.id || ''}`}>
        {replay && (
          <div className="space-y-3 text-xs">
            <div className="flex gap-2">
              <Badge status={replay.workflow.status} />
              <span className="text-slate-500">Created: {replay.workflow.created}</span>
            </div>
            <div className="max-h-80 overflow-y-auto border rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr><th className="p-2 text-left">Time</th><th className="p-2 text-left">Agent.Tool</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Detail</th></tr>
                </thead>
                <tbody>
                  {replay.events.map((e) => (
                    <tr key={e.id} className="border-t border-slate-100">
                      <td className="p-2 whitespace-nowrap">{e.ts}</td>
                      <td className="p-2 font-mono">{e.agent}.{e.tool}</td>
                      <td className="p-2"><Badge status={e.status} /></td>
                      <td className="p-2 break-all text-slate-600">{e.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
