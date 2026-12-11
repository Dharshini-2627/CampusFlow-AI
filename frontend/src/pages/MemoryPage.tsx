import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { FeedbackItem, MemoryItem, Profile } from '../types';
import { Badge, Card, ConfirmModal, EmptyState } from '../components/UI';

const emptyProfile: Profile = {
  name: '', email: '', college: '', degree: '', department: '',
  graduation_year: null, cgpa: null, backlogs: null,
  skills: [], technical_skills: [], programming_languages: [],
  certifications: [], projects: [], preferred_roles: [], preferred_locations: [],
};

const toCsv = (arr?: string[]) => (arr || []).join(', ');
const fromCsv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export function MemoryPage({
  activeWfId,
  onToast,
}: {
  activeWfId: string | null;
  onToast: (m: string, t?: 'info' | 'success' | 'error') => void;
}) {
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [memForm, setMemForm] = useState({ kind: 'preference', key: '', value: '' });
  const [fbForm, setFbForm] = useState({ rating: 5, category: 'helpful', comment: '' });
  const [confirmClear, setConfirmClear] = useState(false);

  const load = async () => {
    const data = await api<{ profile: Profile | null; memories: MemoryItem[]; feedback: FeedbackItem[] }>('memory');
    if (data.profile) setProfile({ ...emptyProfile, ...data.profile });
    setMemories(data.memories || []);
    setFeedback(data.feedback || []);
  };

  useEffect(() => {
    load();
  }, []);

  const saveProfile = async () => {
    try {
      await api('profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      onToast('Student profile saved to persistent memory', 'success');
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const addMemory = async () => {
    try {
      await api('memory/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(memForm),
      });
      setMemForm({ kind: 'preference', key: '', value: '' });
      onToast('Memory stored', 'success');
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const submitFeedback = async () => {
    try {
      const res = await api<{ learned_rule: string }>('memory/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fbForm, wf: activeWfId || '-' }),
      });
      setFbForm({ rating: 5, category: 'helpful', comment: '' });
      onToast(`Feedback saved! Learned rule: ${res.learned_rule}`, 'success');
      load();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-900">Student Profile (Used for Eligibility & Drafting)</h3>
          <button onClick={() => setConfirmClear(true)} className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100">
            Clear Profile
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div><label className="font-semibold text-slate-600">Name</label><input className="w-full mt-1 p-2 border rounded-lg" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Email</label><input className="w-full mt-1 p-2 border rounded-lg" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">College</label><input className="w-full mt-1 p-2 border rounded-lg" value={profile.college} onChange={(e) => setProfile({ ...profile, college: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Degree</label><input className="w-full mt-1 p-2 border rounded-lg" placeholder="B.Tech" value={profile.degree} onChange={(e) => setProfile({ ...profile, degree: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Department</label><input className="w-full mt-1 p-2 border rounded-lg" placeholder="CSE" value={profile.department} onChange={(e) => setProfile({ ...profile, department: e.target.value })} /></div>
          <div><label className="font-semibold text-slate-600">Graduation Year</label><input type="number" className="w-full mt-1 p-2 border rounded-lg" value={profile.graduation_year ?? ''} onChange={(e) => setProfile({ ...profile, graduation_year: e.target.value ? Number(e.target.value) : null })} /></div>
          <div><label className="font-semibold text-slate-600">CGPA</label><input type="number" step="0.01" className="w-full mt-1 p-2 border rounded-lg" value={profile.cgpa ?? ''} onChange={(e) => setProfile({ ...profile, cgpa: e.target.value ? Number(e.target.value) : null })} /></div>
          <div><label className="font-semibold text-slate-600">Active Backlogs</label><input type="number" className="w-full mt-1 p-2 border rounded-lg" value={profile.backlogs ?? ''} onChange={(e) => setProfile({ ...profile, backlogs: e.target.value !== '' ? Number(e.target.value) : null })} /></div>
          <div><label className="font-semibold text-slate-600">Core Skills (CSV)</label><input className="w-full mt-1 p-2 border rounded-lg" value={toCsv(profile.skills)} onChange={(e) => setProfile({ ...profile, skills: fromCsv(e.target.value) })} /></div>
          <div><label className="font-semibold text-slate-600">Programming Languages</label><input className="w-full mt-1 p-2 border rounded-lg" value={toCsv(profile.programming_languages)} onChange={(e) => setProfile({ ...profile, programming_languages: fromCsv(e.target.value) })} /></div>
          <div><label className="font-semibold text-slate-600">Certifications</label><input className="w-full mt-1 p-2 border rounded-lg" value={toCsv(profile.certifications)} onChange={(e) => setProfile({ ...profile, certifications: fromCsv(e.target.value) })} /></div>
          <div><label className="font-semibold text-slate-600">Projects</label><input className="w-full mt-1 p-2 border rounded-lg" value={toCsv(profile.projects)} onChange={(e) => setProfile({ ...profile, projects: fromCsv(e.target.value) })} /></div>
          <div><label className="font-semibold text-slate-600">Preferred Roles</label><input className="w-full mt-1 p-2 border rounded-lg" value={toCsv(profile.preferred_roles)} onChange={(e) => setProfile({ ...profile, preferred_roles: fromCsv(e.target.value) })} /></div>
          <div><label className="font-semibold text-slate-600">Preferred Locations</label><input className="w-full mt-1 p-2 border rounded-lg" value={toCsv(profile.preferred_locations)} onChange={(e) => setProfile({ ...profile, preferred_locations: fromCsv(e.target.value) })} /></div>
        </div>
        <button onClick={saveProfile} className="mt-4 px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-semibold">
          Save Student Profile
        </button>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="text-sm font-bold text-slate-900 mb-3">Feedback & Agent Learning</h3>
          <p className="text-xs text-slate-500 mb-3">Feedback updates learned rules (e.g., "Keep emails concise" or "Include https://github.com/...") that automatically adapt future drafts and recommendations.</p>
          <div className="grid grid-cols-2 gap-2 text-xs mb-2">
            <select value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: Number(e.target.value) })} className="p-2 border rounded-lg">
              {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>Rating: {r}/5</option>)}
            </select>
            <select value={fbForm.category} onChange={(e) => setFbForm({ ...fbForm, category: e.target.value })} className="p-2 border rounded-lg">
              <option value="helpful">Helpful</option>
              <option value="not_helpful">Not Helpful</option>
              <option value="incorrect_result">Incorrect Result</option>
              <option value="improve_recommendation">Improve Recommendation</option>
            </select>
          </div>
          <textarea rows={2} className="w-full p-2 border rounded-lg text-xs mb-2" placeholder="e.g. Keep emails concise and include https://github.com/student" value={fbForm.comment} onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })} />
          <button onClick={submitFeedback} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">Submit Feedback & Teach Agent</button>

          <div className="mt-4 space-y-2 max-h-48 overflow-y-auto">
            {feedback.map((f) => (
              <div key={f.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                <div className="flex justify-between"><Badge status={f.category} /><span className="font-bold">{f.rating}/5</span></div>
                <div className="mt-1 text-slate-700">{f.comment}</div>
                <div className="mt-1 font-mono text-[11px] text-violet-700">Learned: {f.learned_rule}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-bold text-slate-900 mb-3">Persistent Memories ({memories.length})</h3>
          <div className="grid grid-cols-3 gap-2 text-xs mb-3">
            <select value={memForm.kind} onChange={(e) => setMemForm({ ...memForm, kind: e.target.value })} className="p-2 border rounded-lg">
              <option value="preference">Preference</option>
              <option value="learned_rule">Learned Rule</option>
              <option value="note">Note</option>
            </select>
            <input placeholder="Key" value={memForm.key} onChange={(e) => setMemForm({ ...memForm, key: e.target.value })} className="p-2 border rounded-lg" />
            <input placeholder="Value" value={memForm.value} onChange={(e) => setMemForm({ ...memForm, value: e.target.value })} className="p-2 border rounded-lg" />
          </div>
          <button onClick={addMemory} className="px-3 py-1.5 rounded-lg border text-xs font-semibold mb-3">Add Memory</button>
          {memories.length ? (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {memories.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <Badge status={m.kind} /> <b className="ml-1">{m.key}:</b> <span className="text-slate-700">{m.value}</span>
                  </div>
                  <button
                    onClick={async () => { await api(`memory/items/${m.id}`, { method: 'DELETE' }); onToast('Memory deleted', 'success'); load(); }}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No Memories Stored" description="Preferences and workflow history appear here." />
          )}
        </Card>
      </div>

      <ConfirmModal
        open={confirmClear}
        title="Clear Student Profile"
        message="Delete your saved student profile? Existing workflows and audit logs will remain intact."
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          await api('memory/profile?confirm=true', { method: 'DELETE' });
          setProfile(emptyProfile);
          setConfirmClear(false);
          onToast('Profile cleared', 'success');
        }}
      />
    </div>
  );
}
