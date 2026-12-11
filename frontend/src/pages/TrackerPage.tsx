import React, { useEffect, useState } from 'react';
import { Download, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { ApplicationItem } from '../types';
import { Badge, Card, ConfirmModal, EmptyState, Modal } from '../components/UI';

const STATUSES = [
  'Discovered',
  'Eligibility Pending',
  'Eligible',
  'Not Eligible',
  'Preparation',
  'Ready to Apply',
  'Applied',
  'Assessment',
  'Interview',
  'Selected',
  'Rejected',
  'Withdrawn',
];

export function TrackerPage({ onToast }: { onToast: (m: string, t?: 'info' | 'success' | 'error') => void }) {
  const [apps, setApps] = useState<ApplicationItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState<'updated' | 'deadline'>('updated');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<ApplicationItem>>({});
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = async () => {
    const data = await api<ApplicationItem[]>(
      `applications?search=${encodeURIComponent(search)}&status=${encodeURIComponent(statusFilter)}&sort=${sort}`
    );
    setApps(data);
  };

  useEffect(() => {
    load();
  }, [search, statusFilter, sort]);

  const saveApp = async () => {
    try {
      if (editing.id) {
        await api(`applications/${editing.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(editing),
        });
        onToast('Application updated', 'success');
      } else {
        await api('applications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(editing),
        });
        onToast('Application created', 'success');
      }
      setModalOpen(false);
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-bold text-slate-900">Application Tracker ({apps.length})</h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or role..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none"
              />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
              <option value="">All Statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
              <option value="updated">Sort: Recently Updated</option>
              <option value="deadline">Sort: Deadline</option>
            </select>
            {apps[0]?.wf && (
              <a href={`/api/files/${apps[0].wf}/applications.csv`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50">
                <Download className="w-3.5 h-3.5" /> CSV
              </a>
            )}
            <button
              onClick={() => { setEditing({ company: '', role: '', status: 'Discovered', eligibility: 'Eligibility Pending', deadline: '', salary: '', skills: '', progress: 10, notes: '' }); setModalOpen(true); }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Application
            </button>
          </div>
        </div>

        {apps.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 uppercase">
                  <th className="py-2 text-left">Company & Role</th>
                  <th className="py-2 text-left">Eligibility</th>
                  <th className="py-2 text-left">Deadline</th>
                  <th className="py-2 text-left">Salary</th>
                  <th className="py-2 text-left">Progress</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id} className="border-b border-slate-50">
                    <td className="py-2.5">
                      <div className="font-bold text-slate-900">{a.company}</div>
                      <div className="text-slate-500">{a.role}</div>
                    </td>
                    <td className="py-2.5"><Badge status={a.eligibility} /></td>
                    <td className="py-2.5 font-mono">{a.deadline || 'unknown'}</td>
                    <td className="py-2.5">{a.salary || 'unknown'}</td>
                    <td className="py-2.5 w-28">
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-blue-600 to-violet-600" style={{ width: `${a.progress}%` }} />
                      </div>
                      <span className="text-[10px] text-slate-500">{a.progress}%</span>
                    </td>
                    <td className="py-2.5">
                      <select
                        value={a.status}
                        onChange={async (e) => {
                          await api(`applications/${a.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ status: e.target.value }),
                          });
                          onToast('Status updated', 'success');
                          load();
                        }}
                        className="px-2 py-1 rounded border border-slate-200 text-xs"
                      >
                        {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 text-right space-x-1">
                      <button onClick={() => { setEditing(a); setModalOpen(true); }} className="p-1.5 rounded hover:bg-slate-100 text-slate-600"><Edit3 className="w-3.5 h-3.5 inline" /></button>
                      <button onClick={() => setDeleteId(a.id)} className="p-1.5 rounded hover:bg-rose-50 text-rose-600"><Trash2 className="w-3.5 h-3.5 inline" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No Applications Tracked" description="Process a placement notice or click Add Application to start tracking." />
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing.id ? 'Edit Application' : 'New Application'}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div><label className="font-semibold text-slate-600">Company</label><input className="w-full mt-1 p-2 border rounded-lg" value={editing.company || ''} onChange={(e) => setEditing({ ...editing, company: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Role</label><input className="w-full mt-1 p-2 border rounded-lg" value={editing.role || ''} onChange={(e) => setEditing({ ...editing, role: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Deadline</label><input className="w-full mt-1 p-2 border rounded-lg" placeholder="YYYY-MM-DD" value={editing.deadline || ''} onChange={(e) => setEditing({ ...editing, deadline: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Salary / Stipend</label><input className="w-full mt-1 p-2 border rounded-lg" value={editing.salary || ''} onChange={(e) => setEditing({ ...editing, salary: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Progress (%)</label><input type="number" min={0} max={100} className="w-full mt-1 p-2 border rounded-lg" value={editing.progress ?? 0} onChange={(e) => setEditing({ ...editing, progress: Number(e.target.value) })} /></div>
          <div>
            <label className="font-semibold text-slate-600">Status</label>
            <select className="w-full mt-1 p-2 border rounded-lg" value={editing.status || 'Discovered'} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2"><label className="font-semibold text-slate-600">Notes</label><textarea rows={2} className="w-full mt-1 p-2 border rounded-lg" value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={() => setModalOpen(false)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
          <button onClick={saveApp} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold">Save</button>
        </div>
      </Modal>

      <ConfirmModal
        open={!!deleteId}
        title="Delete Application"
        message="Delete this application record permanently?"
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await api(`applications/${deleteId}`, { method: 'DELETE' });
            onToast('Application deleted', 'success');
            setDeleteId(null);
            load();
          }
        }}
      />
    </div>
  );
}
