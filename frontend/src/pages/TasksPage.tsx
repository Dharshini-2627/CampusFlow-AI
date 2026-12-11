import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { TaskItem } from '../types';
import { Badge, Card, ConfirmModal, EmptyState, Modal } from '../components/UI';

export function TasksPage({ onToast }: { onToast: (m: string, t?: 'info' | 'success' | 'error') => void }) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<{ title: string; description: string; priority: TaskItem['priority']; deadline: string }>({
    title: '',
    description: '',
    priority: 'Medium',
    deadline: '',
  });
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = async () => {
    const data = await api<TaskItem[]>(
      `tasks?search=${encodeURIComponent(search)}&priority=${encodeURIComponent(priorityFilter)}`
    );
    setTasks(data);
  };

  useEffect(() => {
    load();
  }, [search, priorityFilter]);

  const createTask = async () => {
    try {
      await api('tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      onToast('Task created', 'success');
      setModalOpen(false);
      setForm({ title: '', description: '', priority: 'Medium', deadline: '' });
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const toggleDone = async (t: TaskItem) => {
    const next = t.status === 'done' ? 'pending' : 'done';
    await api(`tasks/${t.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    load();
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-bold text-slate-900">Task Manager ({tasks.length})</h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none"
              />
            </div>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">
              <option value="">All Priorities</option>
              {['Critical', 'High', 'Medium', 'Low'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-semibold">
              <Plus className="w-3.5 h-3.5" /> New Task
            </button>
          </div>
        </div>

        {tasks.length ? (
          <div className="space-y-2">
            {tasks.map((t) => {
              const overdue = t.status !== 'done' && t.deadline && t.deadline < today;
              return (
                <div key={t.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/70">
                  <div className="flex items-start gap-3">
                    <button onClick={() => toggleDone(t)} className="mt-0.5 text-blue-600">
                      {t.status === 'done' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4" />}
                    </button>
                    <div>
                      <div className={`text-xs font-bold ${t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'}`}>{t.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.tool !== 'manual' ? `Agent tool: ${t.tool}` : t.description || 'Manual task'}
                        {t.deadline ? ` • Due ${t.deadline}` : ''}
                        {overdue && <span className="ml-2 text-rose-600 font-bold">OVERDUE</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge status={t.priority} />
                    <Badge status={t.status} />
                    <button onClick={() => setDeleteId(t.id)} className="p-1.5 rounded hover:bg-rose-50 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No Tasks Yet" description="Tasks are created automatically by the PlanningAgent or manually above." />
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Task">
        <div className="space-y-3 text-xs">
          <div><label className="font-semibold">Title</label><input className="w-full mt-1 p-2 border rounded-lg" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="font-semibold">Description</label><textarea rows={2} className="w-full mt-1 p-2 border rounded-lg" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Priority</label>
              <select className="w-full mt-1 p-2 border rounded-lg" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as any })}>
                {['Critical', 'High', 'Medium', 'Low'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div><label className="font-semibold">Deadline</label><input type="date" className="w-full mt-1 p-2 border rounded-lg" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} /></div>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={() => setModalOpen(false)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
          <button onClick={createTask} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold">Create</button>
        </div>
      </Modal>

      <ConfirmModal
        open={!!deleteId}
        title="Delete Task"
        message="Delete this task permanently?"
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await api(`tasks/${deleteId}`, { method: 'DELETE' });
            onToast('Task deleted', 'success');
            setDeleteId(null);
            load();
          }
        }}
      />
    </div>
  );
}
