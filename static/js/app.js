import { api, esc, getUser, setUser, toast } from './api.js';
import { renderBeforeAfterChart, renderStatusChart } from './charts.js';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'workspace', label: 'Agent Workspace' },
  { id: 'tracker', label: 'Application Tracker' },
  { id: 'workflows', label: 'Workflow Manager' },
  { id: 'approvals', label: 'Approval Center' },
  { id: 'memory', label: 'Memory Center' },
  { id: 'audit', label: 'Audit Center' },
  { id: 'analytics', label: 'Analytics' },
];

const STAGES = ['OBSERVE', 'ANALYZE', 'PLAN', 'VALIDATE', 'EXECUTE', 'VERIFY', 'REMEMBER'];

let activePage = 'dashboard';
let activeWfId = localStorage.getItem('cf_active_wf') || null;
let wfFilter = 'all';
let pollTimer = null;

function badge(text) {
  const cls = String(text || 'unknown').toLowerCase().replace(/\s+/g, '_');
  return `<span class="badge badge-${esc(cls)}">${esc(String(text || 'unknown').replace(/_/g, ' '))}</span>`;
}

function setActiveWf(id) {
  activeWfId = id;
  if (id) localStorage.setItem('cf_active_wf', id);
}

function renderNav(pendingCount = 0) {
  const nav = document.getElementById('nav');
  nav.innerHTML = PAGES.map((p) => {
    const countBadge = p.id === 'approvals' && pendingCount > 0 ? `<span class="nav-badge">${pendingCount}</span>` : '';
    return `<button class="nav-item ${activePage === p.id ? 'active' : ''}" data-page="${p.id}">
      <span>${esc(p.label)}</span>${countBadge}
    </button>`;
  }).join('');
  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.onclick = () => {
      activePage = btn.dataset.page;
      document.getElementById('sidebar').classList.remove('open');
      renderPage();
    };
  });
}

function renderPipeline(stages = [], wfStatus = 'queued') {
  const map = Object.fromEntries((stages || []).map((s) => [s.stage, s]));
  return `<div class="pipeline">
    ${STAGES.map((name) => {
      const entry = map[name];
      const st = entry ? entry.status : wfStatus === 'running' ? 'pending' : 'pending';
      return `<div class="stage-node ${esc(st)}" title="${esc(entry?.summary || 'Waiting')}">
        <div class="stage-name">${name}</div>
        <div class="stage-status">${entry ? `${esc(entry.status)} (${entry.duration_ms ?? 0}ms)` : 'pending'}</div>
      </div>`;
    }).join('')}
  </div>`;
}

async function renderDashboard(el) {
  const data = await api('dashboard');
  const s = data.stats;
  el.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:16px;">
      <div class="card"><div class="kpi-label">Documents Processed</div><div class="kpi-value">${s.notices}</div><div class="kpi-sub">Total placement notices</div></div>
      <div class="card"><div class="kpi-label">Active Workflows</div><div class="kpi-value">${data.active_workflows}</div><div class="kpi-sub">Running, queued, or paused</div></div>
      <div class="card"><div class="kpi-label">Completed Tasks</div><div class="kpi-value">${s.tasks_completed}</div><div class="kpi-sub">${s.tool_actions} tool executions</div></div>
      <div class="card"><div class="kpi-label">Pending Approvals</div><div class="kpi-value">${s.pending_approvals}</div><div class="kpi-sub">Human-in-the-loop gate</div></div>
    </div>

    <div class="grid grid-3" style="margin-bottom:16px;">
      <div class="card"><div class="kpi-label">Agent Success Rate</div><div class="kpi-value">${s.success_rate}%</div><div class="kpi-sub">Completed or awaiting approval</div></div>
      <div class="card"><div class="kpi-label">Injections Blocked</div><div class="kpi-value">${s.blocked_injections}</div><div class="kpi-sub">Caught by SafetyCheckpoint</div></div>
      <div class="card"><div class="kpi-label">Estimated Time Saved</div><div class="kpi-value">${s.estimated_minutes_saved} min</div><div class="kpi-sub">${esc(s.assumption)}</div></div>
    </div>

    <div class="grid grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Workflow Status Distribution</h3></div>
        ${renderStatusChart(s.by_status)}
      </div>
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Upcoming Deadlines</h3>
          <button class="btn btn-secondary btn-sm" id="dashGoTracker">View All</button>
        </div>
        ${
          data.upcoming_deadlines.length
            ? `<div class="table-wrap"><table><thead><tr><th>Company</th><th>Role</th><th>Deadline</th><th>Eligibility</th></tr></thead><tbody>
                ${data.upcoming_deadlines
                  .map(
                    (a) => `<tr>
                    <td><b>${esc(a.company)}</b></td>
                    <td>${esc(a.role)}</td>
                    <td>${esc(a.deadline)}</td>
                    <td>${badge(a.eligibility)}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody></table></div>`
            : '<div class="empty">No upcoming deadlines yet. Upload a notice in Agent Workspace.</div>'
        }
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Recent Agent Activity</h3>
        <button class="btn btn-secondary btn-sm" id="dashGoAudit">Open Audit Center</button>
      </div>
      ${
        data.recent_activity.length
          ? `<div class="table-wrap"><table><thead><tr><th>Time</th><th>Workflow</th><th>Agent</th><th>Tool</th><th>Status</th></tr></thead><tbody>
              ${data.recent_activity
                .map(
                  (r) => `<tr>
                  <td>${esc(r.ts)}</td>
                  <td><code>${esc(r.wf)}</code></td>
                  <td>${esc(r.agent)}</td>
                  <td><code>${esc(r.tool)}</code></td>
                  <td>${badge(r.status)}</td>
                </tr>`
                )
                .join('')}
            </tbody></table></div>`
          : '<div class="empty">No audit activity recorded yet.</div>'
      }
    </div>
  `;
  document.getElementById('dashGoTracker').onclick = () => { activePage = 'tracker'; renderPage(); };
  document.getElementById('dashGoAudit').onclick = () => { activePage = 'audit'; renderPage(); };
}

async function renderWorkspace(el) {
  let wfData = null;
  if (activeWfId) {
    try {
      wfData = await api(`workflows/${activeWfId}`);
    } catch {
      wfData = null;
    }
  }
  const st = wfData?.state || {};
  const notice = st.notice || {};
  const decision = st.decision || {};
  const tasks = st.tasks || [];
  const files = tasks.filter((t) => t.result && !String(t.result).startsWith('skipped'));

  el.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h3 class="card-title">Upload Placement Notice or Circular</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" id="btnSampleTxt">Run Sample TXT</button>
          <button class="btn btn-secondary btn-sm" id="btnSamplePdf">Run Sample PDF</button>
        </div>
      </div>
      <div class="dropzone" id="dropzone">
        <div style="font-weight:700;color:var(--navy-900);margin-bottom:4px;">Drop PDF, DOCX, or TXT notice here, or click to select</div>
        <div style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">Max 5 MB • Untrusted text is sanitized by SafetyCheckpoint before extraction</div>
        <input type="file" id="noticeFile" accept=".pdf,.docx,.txt" style="max-width:280px;" />
        <button class="btn btn-primary" id="btnUpload" style="margin-left:8px;">Run Autonomous Agent</button>
      </div>
    </div>

    ${
      wfData
        ? `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">Workflow <code>${esc(wfData.id)}</code> — ${esc(st.filename || 'notice')}</h3>
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">Status: ${badge(wfData.status)} • Route: ${badge(st.route || 'pending')} • Priority: ${badge(st.priority || 'normal')}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="wfPause">Pause</button>
            <button class="btn btn-secondary btn-sm" id="wfResume">Resume</button>
            <button class="btn btn-secondary btn-sm" id="wfRetry">Retry</button>
            <button class="btn btn-danger btn-sm" id="wfCancel">Cancel</button>
          </div>
        </div>
        ${renderPipeline(st.stages, wfData.status)}
        ${
          (st.rejected_injections || []).length
            ? `<div style="background:var(--danger-bg);color:var(--danger);padding:10px 14px;border-radius:8px;font-size:12.5px;margin-top:10px;">
                <b>SafetyCheckpoint Blocked ${st.rejected_injections.length} Prompt Injection Line(s):</b>
                ${st.rejected_injections.map((x) => `<div>Line ${x.line}: <code>${esc(x.content)}</code></div>`).join('')}
              </div>`
            : ''
        }
      </div>

      <div class="grid grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Agent Reasoning Timeline</h3></div>
          ${
            (st.stages || []).length
              ? `<div style="display:flex;flex-direction:column;gap:10px;">
                  ${st.stages
                    .map(
                      (sg) => `<div style="border-left:3px solid var(--blue-600);padding-left:10px;">
                        <div style="font-weight:700;font-size:12.5px;">${esc(sg.stage)} ${badge(sg.status)}</div>
                        <div style="font-size:12.5px;color:var(--text-muted);">${esc(sg.summary)}</div>
                      </div>`
                    )
                    .join('')}
                </div>`
              : '<div class="empty">Waiting for stages to execute...</div>'
          }
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Eligibility & Recommendations</h3></div>
          ${
            decision.verdict
              ? `
                <div style="margin-bottom:10px;">Verdict: ${badge(decision.verdict)}</div>
                <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;">
                  ${(decision.checks || [])
                    .map(
                      (c) => `<div style="font-size:12.5px;">
                        ${badge(c.ok === true ? 'ok' : c.ok === false ? 'failed' : 'pending')}
                        <b>${esc(c.check)}:</b> ${esc(c.why)}
                      </div>`
                    )
                    .join('')}
                </div>
                ${
                  (decision.missing_skills || []).length
                    ? `<div style="font-size:12.5px;margin-bottom:8px;"><b>Missing Skills:</b> ${decision.missing_skills.map((sk) => `<span class="badge badge-violet">${esc(sk)}</span>`).join(' ')}</div>`
                    : ''
                }
                ${
                  (decision.recommendations || []).length
                    ? `<div style="font-size:12.5px;"><b>Next Actions:</b><ul style="margin:4px 0 0 18px;padding:0;">${decision.recommendations.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`
                    : ''
                }
              `
              : '<div class="empty">Eligibility analysis pending...</div>'
          }
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Extracted Evidence (Zero Hallucination)</h3></div>
          ${
            (st.conflicts || []).length
              ? `<div style="background:var(--warning-bg);color:var(--warning);padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:10px;">
                  <b>Conflicts Detected:</b> ${st.conflicts.map(esc).join(' | ')}
                </div>`
              : ''
          }
          <div class="table-wrap"><table><thead><tr><th>Field</th><th>Value</th><th>Source Line</th></tr></thead><tbody>
            ${Object.entries(notice)
              .filter(([k]) => !k.startsWith('_'))
              .map(
                ([k, v]) => `<tr>
                  <td><b>${esc(k)}</b></td>
                  <td>${esc(v?.value ?? 'unknown')}</td>
                  <td><code style="font-size:11px;">${esc(v?.evidence || 'none')}</code></td>
                </tr>`
              )
              .join('')}
          </tbody></table></div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Planned Actions & Generated Artifacts</h3></div>
          ${
            tasks.length
              ? `<div class="table-wrap" style="margin-bottom:14px;"><table><thead><tr><th>Tool</th><th>Status</th><th>Result</th></tr></thead><tbody>
                  ${tasks.map((t) => `<tr><td><code>${esc(t.tool)}</code></td><td>${badge(t.status)}</td><td>${esc(t.result || 'pending')}</td></tr>`).join('')}
                </tbody></table></div>`
              : '<div class="empty">No tools scheduled.</div>'
          }
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${files
              .map(
                (t) => `<a class="btn btn-secondary btn-sm" href="/api/files/${esc(wfData.id)}/${esc(t.result)}" target="_blank">Download ${esc(t.result)}</a>`
              )
              .join('')}
            ${
              wfData.status === 'completed' && st.email
                ? `<a class="btn btn-secondary btn-sm" href="/api/files/${esc(wfData.id)}/outbox.eml" target="_blank">Download outbox.eml</a>`
                : ''
            }
          </div>
        </div>
      </div>
    `
        : '<div class="card"><div class="empty">No active workflow selected. Upload a notice or run a sample above to see the 7-stage autonomous loop in action.</div></div>'
    }
  `;

  const fileInput = document.getElementById('noticeFile');
  document.getElementById('btnUpload').onclick = async () => {
    if (!fileInput.files[0]) return toast('Please choose a PDF, DOCX, or TXT file', 'error');
    const fd = new FormData();
    fd.append('file', fileInput.files[0]);
    try {
      const res = await api('documents', { method: 'POST', body: fd });
      setActiveWf(res.id);
      toast(`Started workflow ${res.id}`, 'success');
      renderPage();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  document.getElementById('btnSampleTxt').onclick = async () => {
    try {
      const res = await api('samples/notice.txt', { method: 'POST' });
      setActiveWf(res.id);
      toast(`Started sample TXT workflow ${res.id}`, 'success');
      renderPage();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  document.getElementById('btnSamplePdf').onclick = async () => {
    try {
      const res = await api('samples/notice.pdf', { method: 'POST' });
      setActiveWf(res.id);
      toast(`Started sample PDF workflow ${res.id}`, 'success');
      renderPage();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  if (wfData) {
    for (const act of ['pause', 'resume', 'retry', 'cancel']) {
      const btn = document.getElementById('wf' + act[0].toUpperCase() + act.slice(1));
      if (btn) {
        btn.onclick = async () => {
          try {
            await api(`workflows/${wfData.id}/${act}`, { method: 'POST' });
            toast(`Workflow ${act} requested`, 'success');
            renderPage();
          } catch (e) {
            toast(e.message, 'error');
          }
        };
      }
    }
  }
}

async function renderTracker(el) {
  const apps = await api('applications');
  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Application Tracker (${apps.length})</h3>
        ${apps[0] ? `<a class="btn btn-secondary btn-sm" href="/api/files/${esc(apps[0].wf)}/applications.csv" target="_blank">Export CSV</a>` : ''}
      </div>
      ${
        apps.length
          ? `<div class="table-wrap"><table><thead><tr><th>Company & Role</th><th>Eligibility</th><th>Deadline</th><th>Salary</th><th>Skills</th><th>Progress</th><th>Status</th></tr></thead><tbody>
              ${apps
                .map(
                  (a) => `<tr>
                  <td><b>${esc(a.company)}</b><div style="font-size:12px;color:var(--text-muted);">${esc(a.role)}</div></td>
                  <td>${badge(a.eligibility)}</td>
                  <td>${esc(a.deadline)}</td>
                  <td>${esc(a.salary)}</td>
                  <td>${esc(a.skills)}</td>
                  <td>
                    <div class="progress-track"><div class="progress-fill" style="width:${a.progress}%"></div></div>
                    <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">${a.progress}%</div>
                  </td>
                  <td>
                    <select class="app-status" data-id="${esc(a.id)}" style="min-width:120px;">
                      ${['apply', 'verify', 'applied', 'in_review', 'interview', 'skip', 'rejected_by_user']
                        .map((opt) => `<option value="${opt}" ${a.status === opt ? 'selected' : ''}>${opt}</option>`)
                        .join('')}
                    </select>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody></table></div>`
          : '<div class="empty">No applications tracked yet. Process a notice in Agent Workspace first.</div>'
      }
    </div>
  `;
  el.querySelectorAll('.app-status').forEach((sel) => {
    sel.onchange = async () => {
      try {
        await api(`applications/${sel.dataset.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: sel.value }),
        });
        toast('Application status updated', 'success');
      } catch (e) {
        toast(e.message, 'error');
      }
    };
  });
}

async function renderWorkflows(el) {
  const all = await api('workflows');
  const filtered = all.filter((w) => {
    if (wfFilter === 'active') return ['running', 'queued', 'interrupted', 'waiting_approval'].includes(w.status);
    if (wfFilter === 'paused') return w.status === 'paused';
    if (wfFilter === 'completed') return w.status === 'completed';
    if (wfFilter === 'failed') return ['failed', 'cancelled'].includes(w.status);
    return true;
  });

  el.innerHTML = `
    <div class="card">
      <div class="card-header"><h3 class="card-title">Workflow Manager (${all.length})</h3></div>
      <div class="tabs">
        ${['all', 'active', 'paused', 'completed', 'failed']
          .map((t) => `<button class="tab ${wfFilter === t ? 'active' : ''}" data-filter="${t}">${t.toUpperCase()}</button>`)
          .join('')}
      </div>
      ${
        filtered.length
          ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Company / Role</th><th>Status</th><th>Step</th><th>Route</th><th>Controls</th></tr></thead><tbody>
              ${filtered
                .map(
                  (w) => `<tr>
                  <td><code>${esc(w.id)}</code><div style="font-size:11px;color:var(--text-muted);">${esc(w.filename)}</div></td>
                  <td><b>${esc(w.company)}</b><div style="font-size:12px;color:var(--text-muted);">${esc(w.role)}</div></td>
                  <td>${badge(w.status)}</td>
                  <td>${w.step}</td>
                  <td>${badge(w.route)}</td>
                  <td style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-secondary btn-sm wf-open" data-id="${esc(w.id)}">Inspect</button>
                    <button class="btn btn-secondary btn-sm wf-act" data-id="${esc(w.id)}" data-act="pause">Pause</button>
                    <button class="btn btn-secondary btn-sm wf-act" data-id="${esc(w.id)}" data-act="resume">Resume</button>
                    <button class="btn btn-secondary btn-sm wf-act" data-id="${esc(w.id)}" data-act="retry">Retry</button>
                    <button class="btn btn-danger btn-sm wf-act" data-id="${esc(w.id)}" data-act="cancel">Cancel</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody></table></div>`
          : '<div class="empty">No workflows match this filter.</div>'
      }
    </div>
  `;
  el.querySelectorAll('.tab').forEach((b) => {
    b.onclick = () => { wfFilter = b.dataset.filter; renderPage(); };
  });
  el.querySelectorAll('.wf-open').forEach((b) => {
    b.onclick = () => { setActiveWf(b.dataset.id); activePage = 'workspace'; renderPage(); };
  });
  el.querySelectorAll('.wf-act').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`workflows/${b.dataset.id}/${b.dataset.act}`, { method: 'POST' });
        toast(`Workflow ${b.dataset.act} triggered`, 'success');
        renderPage();
      } catch (e) {
        toast(e.message, 'error');
      }
    };
  });
}

async function renderApprovals(el) {
  const [pending, history] = await Promise.all([api('approvals'), api('approvals/history')]);
  el.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header"><h3 class="card-title">Pending Human Approvals (${pending.length})</h3></div>
      ${
        pending.length
          ? pending
              .map((ap) => {
                const payload = JSON.parse(ap.payload);
                return `<div class="card" style="background:var(--bg);margin-bottom:12px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <div><b>Outbound Email Draft</b> • Workflow <code>${esc(ap.wf)}</code></div>
                    <span class="badge badge-pending">Requires Human Approval</span>
                  </div>
                  <div style="font-size:12.5px;margin-bottom:8px;"><b>To:</b> ${esc(payload.to)} | <b>Subject:</b> ${esc(payload.subject)}</div>
                  <pre class="code-box" style="margin-bottom:12px;">${esc(payload.body)}</pre>
                  <div style="display:flex;gap:8px;">
                    <button class="btn btn-success btn-sm ap-dec" data-id="${esc(ap.id)}" data-v="true">Approve & Save to Outbox (.eml)</button>
                    <button class="btn btn-danger btn-sm ap-dec" data-id="${esc(ap.id)}" data-v="false">Reject</button>
                  </div>
                </div>`;
              })
              .join('')
          : '<div class="empty">No pending external actions. All caught up!</div>'
      }
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">Approval History</h3></div>
      ${
        history.length
          ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Workflow</th><th>Status</th><th>Created</th></tr></thead><tbody>
              ${history.map((h) => `<tr><td><code>${esc(h.id)}</code></td><td><code>${esc(h.wf)}</code></td><td>${badge(h.status)}</td><td>${esc(h.created)}</td></tr>`).join('')}
            </tbody></table></div>`
          : '<div class="empty">No approval records yet.</div>'
      }
    </div>
  `;
  el.querySelectorAll('.ap-dec').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`approvals/${b.dataset.id}?approve=${b.dataset.v}`, { method: 'POST' });
        toast(b.dataset.v === 'true' ? 'Approved and saved to local .eml outbox' : 'Action rejected', 'success');
        renderPage();
      } catch (e) {
        toast(e.message, 'error');
      }
    };
  });
}

async function renderMemory(el) {
  const mem = await api('memory');
  const p = mem.profile || {};
  el.innerHTML = `
    <div class="grid grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Student Profile</h3>
          <button class="btn btn-danger btn-sm" id="btnForgetProfile">Clear Profile</button>
        </div>
        <div class="form-grid">
          <div class="field"><label>Full Name</label><input class="input" id="pName" value="${esc(p.name || '')}"></div>
          <div class="field"><label>Degree</label><input class="input" id="pDegree" value="${esc(p.degree || '')}" placeholder="B.Tech"></div>
          <div class="field"><label>Department</label><input class="input" id="pDept" value="${esc(p.department || '')}" placeholder="CSE"></div>
          <div class="field"><label>CGPA</label><input class="input" id="pCgpa" type="number" step="0.01" value="${p.cgpa ?? ''}"></div>
          <div class="field"><label>Active Backlogs</label><input class="input" id="pBacklogs" type="number" value="${p.backlogs ?? ''}"></div>
          <div class="field"><label>Skills (comma-separated)</label><input class="input" id="pSkills" value="${esc((p.skills || []).join(', '))}"></div>
        </div>
        <button class="btn btn-primary" id="btnSaveProfile" style="margin-top:14px;">Save Profile</button>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Feedback & Agent Learning</h3></div>
        <p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">Feedback submitted here updates persistent memory rules (e.g., "Keep emails concise" or "Include GitHub https://github.com/...") and adapts future drafts and recommendations.</p>
        <div class="form-grid">
          <div class="field"><label>Rating (1-5)</label><select id="fbRating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
          <div class="field"><label>Category</label><select id="fbCat"><option value="email_draft">Email Draft</option><option value="eligibility">Eligibility</option><option value="general">General</option></select></div>
        </div>
        <div class="field" style="margin-top:10px;"><label>Feedback Comment</label><textarea id="fbComment" rows="3" placeholder="e.g., Please keep emails concise and include my GitHub https://github.com/student"></textarea></div>
        <button class="btn btn-primary" id="btnSubmitFb" style="margin-top:12px;">Submit Feedback & Teach Agent</button>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Persistent Memories & Learned Rules (${mem.memories.length})</h3></div>
        <div class="form-grid" style="margin-bottom:12px;">
          <select id="memKind"><option value="preference">Preference</option><option value="learned_rule">Learned Rule</option><option value="note">Note</option></select>
          <input class="input" id="memKey" placeholder="Key (e.g. email_style)">
          <input class="input" id="memVal" placeholder="Value (e.g. concise)">
          <button class="btn btn-secondary" id="btnAddMem">Add Memory</button>
        </div>
        ${
          mem.memories.length
            ? `<div class="table-wrap"><table><thead><tr><th>Kind</th><th>Key</th><th>Value</th><th></th></tr></thead><tbody>
                ${mem.memories
                  .map(
                    (m) => `<tr>
                    <td>${badge(m.kind)}</td>
                    <td><b>${esc(m.key)}</b></td>
                    <td>${esc(m.value)}</td>
                    <td><button class="btn btn-danger btn-sm del-mem" data-id="${esc(m.id)}">Delete</button></td>
                  </tr>`
                  )
                  .join('')}
              </tbody></table></div>`
            : '<div class="empty">No memories stored yet.</div>'
        }
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Feedback History (${mem.feedback.length})</h3></div>
        ${
          mem.feedback.length
            ? `<div class="table-wrap"><table><thead><tr><th>Rating</th><th>Comment</th><th>Learned Rule</th></tr></thead><tbody>
                ${mem.feedback.map((f) => `<tr><td>${f.rating}/5</td><td>${esc(f.comment)}</td><td><code>${esc(f.learned_rule)}</code></td></tr>`).join('')}
              </tbody></table></div>`
            : '<div class="empty">No feedback submitted yet.</div>'
        }
      </div>
    </div>
  `;

  document.getElementById('btnSaveProfile').onclick = async () => {
    try {
      await api('profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('pName').value,
          degree: document.getElementById('pDegree').value,
          department: document.getElementById('pDept').value,
          cgpa: document.getElementById('pCgpa').value ? Number(document.getElementById('pCgpa').value) : null,
          backlogs: document.getElementById('pBacklogs').value !== '' ? Number(document.getElementById('pBacklogs').value) : null,
          skills: document.getElementById('pSkills').value.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      toast('Profile saved to persistent memory', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  document.getElementById('btnForgetProfile').onclick = async () => {
    try {
      await api('memory/profile?confirm=true', { method: 'DELETE' });
      toast('Profile deleted', 'success');
      renderPage();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  document.getElementById('btnSubmitFb').onclick = async () => {
    try {
      const res = await api('memory/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wf: activeWfId || '-',
          rating: Number(document.getElementById('fbRating').value),
          category: document.getElementById('fbCat').value,
          comment: document.getElementById('fbComment').value,
        }),
      });
      toast(`Feedback saved! Learned: ${res.learned_rule}`, 'success');
      renderPage();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  document.getElementById('btnAddMem').onclick = async () => {
    try {
      await api('memory/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: document.getElementById('memKind').value,
          key: document.getElementById('memKey').value,
          value: document.getElementById('memVal').value,
        }),
      });
      toast('Memory saved', 'success');
      renderPage();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  el.querySelectorAll('.del-mem').forEach((b) => {
    b.onclick = async () => {
      await api(`memory/items/${b.dataset.id}`, { method: 'DELETE' });
      toast('Memory deleted', 'success');
      renderPage();
    };
  });
}

async function renderAudit(el) {
  const rows = await api('audit');
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><h3 class="card-title">Centralized Audit Log (${rows.length})</h3></div>
      ${
        rows.length
          ? `<div class="table-wrap"><table><thead><tr><th>Timestamp</th><th>Workflow</th><th>Agent</th><th>Tool</th><th>Status</th><th>Details</th><th>Replay</th></tr></thead><tbody>
              ${rows
                .slice(0, 120)
                .map(
                  (r) => `<tr>
                  <td style="white-space:nowrap;">${esc(r.ts)}</td>
                  <td><code>${esc(r.wf)}</code></td>
                  <td>${esc(r.agent)}</td>
                  <td><code>${esc(r.tool)}</code></td>
                  <td>${badge(r.status)}</td>
                  <td style="max-width:340px;overflow-wrap:anywhere;font-size:12px;">${esc(r.detail)}</td>
                  <td>${r.wf && r.wf !== '-' ? `<button class="btn btn-secondary btn-sm replay-btn" data-wf="${esc(r.wf)}">Replay</button>` : ''}</td>
                </tr>`
                )
                .join('')}
            </tbody></table></div>`
          : '<div class="empty">No audit events yet.</div>'
      }
    </div>
  `;
  el.querySelectorAll('.replay-btn').forEach((b) => {
    b.onclick = async () => {
      try {
        const rep = await api(`workflows/${b.dataset.wf}/replay`);
        const modalHost = document.getElementById('modalHost');
        modalHost.innerHTML = `
          <div class="modal-backdrop" id="closeModal">
            <div class="modal" onclick="event.stopPropagation()">
              <div class="card-header">
                <h3 class="card-title">Workflow Replay: <code>${esc(rep.workflow.id)}</code></h3>
                <button class="btn btn-secondary btn-sm" id="btnCloseReplay">Close</button>
              </div>
              ${renderPipeline(rep.workflow.state?.stages, rep.workflow.status)}
              <h4 style="margin:14px 0 8px;">Execution Events (${rep.events.length})</h4>
              <div class="table-wrap"><table><thead><tr><th>Time</th><th>Agent.Tool</th><th>Status</th><th>Detail</th></tr></thead><tbody>
                ${rep.events.map((e) => `<tr><td>${esc(e.ts)}</td><td><code>${esc(e.agent)}.${esc(e.tool)}</code></td><td>${badge(e.status)}</td><td style="font-size:12px;">${esc(e.detail)}</td></tr>`).join('')}
              </tbody></table></div>
            </div>
          </div>
        `;
        document.getElementById('closeModal').onclick = () => { modalHost.innerHTML = ''; };
        document.getElementById('btnCloseReplay').onclick = () => { modalHost.innerHTML = ''; };
      } catch (e) {
        toast(e.message, 'error');
      }
    };
  });
}

async function renderAnalytics(el) {
  const s = await api('analytics');
  el.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:16px;">
      <div class="card"><div class="kpi-label">Time Saved (Est.)</div><div class="kpi-value">${s.estimated_minutes_saved} min</div><div class="kpi-sub">${esc(s.assumption)}</div></div>
      <div class="card"><div class="kpi-label">Automation Success</div><div class="kpi-value">${s.success_rate}%</div><div class="kpi-sub">Across ${s.notices} notice(s)</div></div>
      <div class="card"><div class="kpi-label">Tasks Completed</div><div class="kpi-value">${s.tasks_completed}</div><div class="kpi-sub">${s.tool_actions} tool calls</div></div>
      <div class="card"><div class="kpi-label">Safety Blocks</div><div class="kpi-value">${s.blocked_injections}</div><div class="kpi-sub">Prompt injections stopped</div></div>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Before vs After Workflow Comparison</h3></div>
        ${renderBeforeAfterChart(s.manual_minutes_baseline, s.agent_minutes_actual)}
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Workflow Outcomes</h3></div>
        ${renderStatusChart(s.by_status)}
      </div>
    </div>
  `;
}

async function renderPage() {
  const titleMap = Object.fromEntries(PAGES.map((p) => [p.id, p.label]));
  document.getElementById('pageTitle').textContent = titleMap[activePage] || 'Dashboard';

  let pendingCount = 0;
  try {
    const aps = await api('approvals');
    pendingCount = aps.length;
  } catch {
    pendingCount = 0;
  }
  renderNav(pendingCount);

  const view = document.getElementById('view');
  view.innerHTML = '<div class="card"><div class="skeleton" style="width:45%;margin-bottom:12px;"></div><div class="skeleton" style="width:80%;"></div></div>';

  try {
    if (activePage === 'dashboard') await renderDashboard(view);
    else if (activePage === 'workspace') await renderWorkspace(view);
    else if (activePage === 'tracker') await renderTracker(view);
    else if (activePage === 'workflows') await renderWorkflows(view);
    else if (activePage === 'approvals') await renderApprovals(view);
    else if (activePage === 'memory') await renderMemory(view);
    else if (activePage === 'audit') await renderAudit(view);
    else if (activePage === 'analytics') await renderAnalytics(view);
  } catch (e) {
    view.innerHTML = `<div class="card" style="border-color:var(--danger);color:var(--danger);"><b>Error loading view:</b> ${esc(e.message)}</div>`;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const userInput = document.getElementById('userInput');
  userInput.value = getUser();
  document.getElementById('btnSwitchUser').onclick = () => {
    userInput.value = setUser(userInput.value);
    toast(`Switched workspace to user '${getUser()}'`, 'success');
    renderPage();
  };
  document.getElementById('menuBtn').onclick = () => {
    document.getElementById('sidebar').classList.toggle('open');
  };
  document.getElementById('btnRefresh').onclick = () => renderPage();

  renderPage();
  pollTimer = setInterval(() => {
    if (activePage === 'workspace' || activePage === 'workflows' || activePage === 'dashboard') {
      renderPage();
    }
  }, 5000);
});
