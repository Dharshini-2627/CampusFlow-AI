import React, { useEffect, useState } from 'react';
import { Copy, Edit3, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { ApprovalItem } from '../types';
import { Badge, Card, EmptyState, Modal } from '../components/UI';

export function ApprovalsPage({ onToast }: { onToast: (m: string, t?: 'info' | 'success' | 'error') => void }) {
  const [pending, setPending] = useState<ApprovalItem[]>([]);
  const [history, setHistory] = useState<ApprovalItem[]>([]);
  const [editing, setEditing] = useState<{ id: string; to: string; subject: string; body: string } | null>(null);

  const load = async () => {
    const [p, h] = await Promise.all([
      api<ApprovalItem[]>('approvals'),
      api<ApprovalItem[]>('approvals/history'),
    ]);
    setPending(p);
    setHistory(h);
  };

  useEffect(() => {
    load();
  }, []);

  const decide = async (id: string, approve: boolean) => {
    try {
      await api(`approvals/${id}?approve=${approve}`, { method: 'POST' });
      onToast(approve ? 'Approved and saved to local .eml outbox' : 'Action rejected', 'success');
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const saveDraft = async () => {
    if (!editing) return;
    await api(`approvals/${editing.id}/draft`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: editing.to, subject: editing.subject, body: editing.body }),
    });
    onToast('Draft updated', 'success');
    setEditing(null);
    load();
  };

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-violet-600" />
            Pending Human Approvals ({pending.length})
          </h3>
        </div>
        {pending.length ? (
          <div className="space-y-4">
            {pending.map((ap) => {
              const payload = JSON.parse(ap.payload);
              return (
                <div key={ap.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="text-xs">
                      <span className="font-bold text-slate-900">{ap.action_name || 'send_email'}</span> • Agent: <span className="font-semibold">{ap.requesting_agent || 'ExecutionAgent'}</span> • Workflow <code>{ap.wf}</code>
                    </div>
                    <div className="flex gap-2">
                      <Badge status={ap.risk_level || 'high'} />
                      <Badge status={ap.status} />
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 mb-2">
                    <b>Reason:</b> {ap.reason} • <b>Created:</b> {ap.created}
                  </div>
                  <div className="text-xs mb-2"><b>To:</b> {payload.to} | <b>Subject:</b> {payload.subject}</div>
                  <pre className="bg-slate-900 text-slate-100 p-3 rounded-lg text-xs whitespace-pre-wrap mb-3">{payload.body}</pre>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => decide(ap.id, true)} className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
                      Approve & Save to Outbox (.eml)
                    </button>
                    <button onClick={() => decide(ap.id, false)} className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700">
                      Reject
                    </button>
                    <button
                      onClick={() => setEditing({ id: ap.id, to: payload.to, subject: payload.subject, body: payload.body })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit Draft
                    </button>
                    <button
                      onClick={() => { navigator.clipboard?.writeText(payload.body); onToast('Draft copied to clipboard', 'info'); }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                    >
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No Pending Approvals" description="All external actions requiring human review have been processed." />
        )}
      </Card>

      <Card>
        <h3 className="text-sm font-bold text-slate-900 mb-3">Approval History ({history.length})</h3>
        {history.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 uppercase">
                  <th className="py-2 text-left">ID</th>
                  <th className="py-2 text-left">Action</th>
                  <th className="py-2 text-left">Workflow</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-left">Created</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-slate-50">
                    <td className="py-2 font-mono">{h.id}</td>
                    <td className="py-2">{h.action_name || 'send_email'}</td>
                    <td className="py-2 font-mono">{h.wf}</td>
                    <td className="py-2"><Badge status={h.status} /></td>
                    <td className="py-2 text-slate-500">{h.created}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No Approval History" description="Approved and rejected requests will appear here." />
        )}
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Email Draft Before Approval">
        {editing && (
          <div className="space-y-3 text-xs">
            <div><label className="font-semibold">To</label><input className="w-full mt-1 p-2 border rounded-lg" value={editing.to} onChange={(e) => setEditing({ ...editing, to: e.target.value })} /></div>
            <div><label className="font-semibold">Subject</label><input className="w-full mt-1 p-2 border rounded-lg" value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} /></div>
            <div><label className="font-semibold">Body</label><textarea rows={7} className="w-full mt-1 p-2 border rounded-lg font-mono" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border font-semibold">Cancel</button>
              <button onClick={saveDraft} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold">Save Draft</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
