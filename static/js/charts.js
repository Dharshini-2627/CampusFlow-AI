import { esc } from './api.js';

const STATUS_COLORS = {
  completed: '#059669',
  waiting_approval: '#d97706',
  running: '#2563eb',
  queued: '#3b82f6',
  paused: '#7c3aed',
  failed: '#dc2626',
  cancelled: '#64748b',
  interrupted: '#ea580c',
};

export function renderStatusChart(byStatus) {
  const entries = Object.entries(byStatus || {});
  if (!entries.length) {
    return '<div class="empty">No workflow runs yet to chart.</div>';
  }
  const total = entries.reduce((acc, [, v]) => acc + v, 0) || 1;
  return `
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${entries
        .map(([k, v]) => {
          const pct = Math.round((v / total) * 100);
          const color = STATUS_COLORS[k] || '#2563eb';
          return `
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
                <span style="font-weight:600;text-transform:capitalize;">${esc(k.replace('_', ' '))}</span>
                <span style="color:#64748b;">${v} (${pct}%)</span>
              </div>
              <div class="progress-track">
                <div style="width:${pct}%;height:100%;background:${color};border-radius:999px;"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderBeforeAfterChart(manualMinutes, agentMinutes) {
  const m = Number(manualMinutes || 0);
  const a = Number(agentMinutes || 0);
  const max = Math.max(m, a, 10);
  const mWidth = Math.round((m / max) * 100);
  const aWidth = Math.max(Math.round((a / max) * 100), a > 0 ? 4 : 0);

  return `
    <svg viewBox="0 0 460 128" width="100%" height="128" role="img" aria-label="Before and after workflow time comparison">
      <text x="0" y="20" font-size="12" font-weight="600" fill="#0f172a">Manual Notice-to-Application Process</text>
      <rect x="0" y="28" width="460" height="22" rx="6" fill="#f1f5f9" />
      <rect x="0" y="28" width="${(mWidth * 4.6).toFixed(1)}" height="22" rx="6" fill="#94a3b8" />
      <text x="10" y="43" font-size="11" font-weight="700" fill="#0f172a">${m} min (est.)</text>

      <text x="0" y="76" font-size="12" font-weight="600" fill="#0f172a">CampusFlow AI Autonomous Pipeline</text>
      <rect x="0" y="84" width="460" height="22" rx="6" fill="#f1f5f9" />
      <rect x="0" y="84" width="${(aWidth * 4.6).toFixed(1)}" height="22" rx="6" fill="url(#cfGrad)" />
      <text x="10" y="99" font-size="11" font-weight="700" fill="#1e1b4b">${a} min</text>

      <defs>
        <linearGradient id="cfGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#2563eb" />
          <stop offset="100%" stop-color="#7c3aed" />
        </linearGradient>
      </defs>
    </svg>
  `;
}
