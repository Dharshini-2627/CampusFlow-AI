import React, { useEffect, useState } from 'react';
import { Download, Eye, FileUp, Pause, Play, RotateCcw, Search, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { api } from '../api/client';
import { DocumentItem, Workflow } from '../types';
import { Badge, Card, ConfirmModal, EmptyState, Modal } from '../components/UI';

const STAGES = ['OBSERVE', 'UNDERSTAND', 'PLAN', 'VALIDATE', 'EXECUTE', 'VERIFY', 'REMEMBER'] as const;

export function WorkspacePage({
  activeWfId,
  onSelectWf,
  onToast,
}: {
  activeWfId: string | null;
  onSelectWf: (id: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}) {
  const [wf, setWf] = useState<Workflow | null>(null);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [search, setSearch] = useState('');
  const [dragging, setDragging] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadData = async () => {
    try {
      const dList = await api<DocumentItem[]>(`documents?search=${encodeURIComponent(search)}`);
      setDocs(dList);
      if (activeWfId) {
        const w = await api<Workflow>(`workflows/${activeWfId}`);
        setWf(w);
      }
    } catch {
      /* ignore missing wf */
    }
  };

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 3000);
    return () => clearInterval(timer);
  }, [activeWfId, search]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      if (fileList.length === 1) {
        fd.append('file', fileList[0]);
        const res = await api<{ id: string; duplicate_of?: string }>('documents', { method: 'POST', body: fd });
        onSelectWf(res.id);
        onToast(
          res.duplicate_of ? `Duplicate notice detected; started workflow ${res.id}` : `Started workflow ${res.id}`,
          'success'
        );
      } else {
        Array.from(fileList).forEach((f) => fd.append('files', f));
        const res = await api<{ uploaded: Array<{ id: string }> }>('documents/batch', { method: 'POST', body: fd });
        if (res.uploaded[0]) onSelectWf(res.uploaded[0].id);
        onToast(`Uploaded ${res.uploaded.length} documents`, 'success');
      }
      loadData();
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const runSample = async (name: 'notice.txt' | 'notice.pdf') => {
    try {
      const res = await api<{ id: string }>(`samples/${name}`, { method: 'POST' });
      onSelectWf(res.id);
      onToast(`Started sample ${name} (${res.id})`, 'success');
      loadData();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const controlWf = async (act: 'pause' | 'resume' | 'retry' | 'cancel') => {
    if (!wf) return;
    try {
      await api(`workflows/${wf.id}/${act}`, { method: 'POST' });
      onToast(`Workflow ${act} requested`, 'success');
      loadData();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const st = wf?.state || {};
  const stageMap = Object.fromEntries((st.stages || []).map((s) => [s.stage, s]));
  const files = (st.tasks || []).filter((t) => t.result && !String(t.result).startsWith('skipped'));

  return (
    <div className="space-y-5">
      {/* Upload */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Upload Placement Notice or Circular</h3>
            <p className="text-xs text-slate-500">Supports single or multiple PDF, DOCX, and TXT files (max 5 MB each)</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => runSample('notice.txt')} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50">
              Run Sample TXT
            </button>
            <button onClick={() => runSample('notice.pdf')} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50">
              Run Sample PDF
            </button>
          </div>
        </div>

        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
          className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
            dragging ? 'border-blue-600 bg-blue-50/70' : 'border-slate-300 bg-slate-50 hover:border-blue-400'
          }`}
        >
          <FileUp className="w-7 h-7 text-blue-600 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-800">
            {uploading ? 'Uploading & starting autonomous pipeline...' : 'Drag & drop notices here, or click to browse'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Untrusted document content is sanitized by SafetyCheckpoint before extraction</div>
          <input type="file" multiple accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
        </label>
      </Card>

      {/* Active Workflow 7-Stage Pipeline */}
      {wf && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">Workflow <code className="text-blue-700">{wf.id}</code> — {st.filename || 'notice'}</h3>
                <Badge status={wf.status} />
                {st.route && <Badge status={st.route} />}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Category: {st.category || 'pending'} • Priority: {st.priority || 'Medium'}</div>
            </div>
            <div className="flex gap-1.5">
              <button onClick={() => controlWf('pause')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"><Pause className="w-3.5 h-3.5" />Pause</button>
              <button onClick={() => controlWf('resume')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"><Play className="w-3.5 h-3.5" />Resume</button>
              <button onClick={() => controlWf('retry')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"><RotateCcw className="w-3.5 h-3.5" />Retry</button>
              <button onClick={() => controlWf('cancel')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"><XCircle className="w-3.5 h-3.5" />Cancel</button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mb-4">
            {STAGES.map((name) => {
              const entry = stageMap[name];
              const cls =
                entry?.status === 'done'
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : entry?.status === 'failed'
                  ? 'border-rose-200 bg-rose-50'
                  : entry?.status === 'running'
                  ? 'border-blue-400 bg-blue-50'
                  : 'border-slate-200 bg-slate-50';
              return (
                <div key={name} title={entry?.summary || 'Pending'} className={`rounded-xl border p-2.5 text-center ${cls}`}>
                  <div className="text-[11px] font-extrabold text-slate-900">{name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{entry ? `${entry.status} (${entry.duration_ms}ms)` : 'pending'}</div>
                </div>
              );
            })}
          </div>

          {(st.rejected_injections || []).length > 0 && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 mb-4 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">SafetyCheckpoint Blocked {st.rejected_injections!.length} Prompt Injection Line(s)</div>
                {st.rejected_injections!.map((x, idx) => (
                  <div key={idx} className="font-mono mt-0.5">Line {x.line}: {x.content}</div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Extracted Evidence (Zero Hallucination)</h4>
              <div className="max-h-64 overflow-y-auto border border-slate-100 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr><th className="p-2 text-left">Field</th><th className="p-2 text-left">Value</th><th className="p-2 text-left">Source Line</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(st.notice || {})
                      .filter(([k]) => !k.startsWith('_'))
                      .map(([k, v]) => (
                        <tr key={k} className="border-t border-slate-100">
                          <td className="p-2 font-semibold">{k}</td>
                          <td className="p-2">{String(v?.value ?? 'unknown')}</td>
                          <td className="p-2 font-mono text-[11px] text-slate-500">{v?.evidence || 'none'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Eligibility & Recommendations</h4>
                {st.decision ? (
                  <div className="space-y-1.5 text-xs">
                    <div>Verdict: <Badge status={st.decision.verdict} /></div>
                    {st.decision.checks.map((c, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <Badge status={c.ok === true ? 'ok' : c.ok === false ? 'failed' : 'pending'} />
                        <span className="font-semibold">{c.check}:</span>
                        <span className="text-slate-600">{c.why}</span>
                      </div>
                    ))}
                    {st.decision.recommendations.map((r, i) => (
                      <div key={i} className="text-slate-700 bg-blue-50/60 border border-blue-100 rounded-lg px-2.5 py-1.5">{r}</div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400">Waiting for eligibility evaluation...</div>
                )}
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Generated Artifacts</h4>
                <div className="flex flex-wrap gap-2">
                  {files.map((t) => (
                    <a
                      key={t.tool}
                      href={`/api/files/${wf.id}/${t.result}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" /> {t.result}
                    </a>
                  ))}
                  {wf.status === 'completed' && st.email && (
                    <a
                      href={`/api/files/${wf.id}/outbox.eml`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> outbox.eml
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Document Library */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-bold text-slate-900">Document Repository ({docs.length})</h3>
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-blue-500"
            />
          </div>
        </div>
        {docs.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 uppercase">
                  <th className="py-2 text-left">Filename</th>
                  <th className="py-2 text-left">Category</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-left">Uploaded</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id} className="border-b border-slate-50">
                    <td className="py-2.5 font-semibold text-slate-900">{d.filename} <span className="text-[11px] text-slate-400">({Math.round(d.file_size / 1024) || 1} KB)</span></td>
                    <td className="py-2.5">{d.category}</td>
                    <td className="py-2.5"><Badge status={d.status} /></td>
                    <td className="py-2.5 text-slate-500">{d.created}</td>
                    <td className="py-2.5 text-right space-x-1.5">
                      {d.wf_id && (
                        <button onClick={() => onSelectWf(d.wf_id!)} className="px-2 py-1 rounded bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100">
                          Inspect Run
                        </button>
                      )}
                      <button onClick={() => setPreviewDoc(d)} className="p-1.5 rounded hover:bg-slate-100 text-slate-600" title="Preview">
                        <Eye className="w-3.5 h-3.5 inline" />
                      </button>
                      <button
                        onClick={async () => {
                          const res = await api<{ id: string }>(`documents/${d.id}/reprocess`, { method: 'POST' });
                          onSelectWf(res.id);
                          onToast(`Reprocessing in workflow ${res.id}`, 'success');
                          loadData();
                        }}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                        title="Reprocess"
                      >
                        <RotateCcw className="w-3.5 h-3.5 inline" />
                      </button>
                      <a href={`/api/documents/${d.id}/download`} className="p-1.5 rounded hover:bg-slate-100 text-slate-600 inline-block" title="Download">
                        <Download className="w-3.5 h-3.5" />
                      </a>
                      <button onClick={() => setDeleteId(d.id)} className="p-1.5 rounded hover:bg-rose-50 text-rose-600" title="Delete">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No Documents Found" description="Upload placement notices above to build your searchable repository." />
        )}
      </Card>

      <Modal open={!!previewDoc} onClose={() => setPreviewDoc(null)} title={`Document Preview: ${previewDoc?.filename || ''}`}>
        <pre className="bg-slate-900 text-slate-100 p-4 rounded-xl text-xs whitespace-pre-wrap max-h-96 overflow-y-auto">
          {previewDoc?.extracted_text}
        </pre>
      </Modal>

      <ConfirmModal
        open={!!deleteId}
        title="Delete Document"
        message="Are you sure you want to delete this document and its stored file? Existing audit records remain preserved."
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await api(`documents/${deleteId}`, { method: 'DELETE' });
            onToast('Document deleted', 'success');
            setDeleteId(null);
            loadData();
          }
        }}
      />
    </div>
  );
}
