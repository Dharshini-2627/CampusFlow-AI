/** @typedef {import('../types.d.ts').Profile} Profile */

let currentUser = localStorage.getItem('cf_user') || 'demo';

export function getUser() {
  return currentUser;
}

export function setUser(u) {
  const cleaned = (u || '').trim().replace(/[^a-zA-Z0-9_]/g, '') || 'demo';
  currentUser = cleaned.slice(0, 30);
  localStorage.setItem('cf_user', currentUser);
  return currentUser;
}

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toast(msg, type = 'info') {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

export async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('X-User', getUser());
  const res = await fetch('/api/' + path.replace(/^\/+/, ''), { ...options, headers });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = data?.detail ? (typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)) : res.statusText;
    throw new Error(detail || 'Request failed');
  }
  return data;
}
