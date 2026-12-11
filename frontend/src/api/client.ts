let currentUser = localStorage.getItem('cf_user') || 'demo';

export function getUser(): string {
  return currentUser;
}

export function setUser(u: string): string {
  const cleaned = (u || '').trim().replace(/[^a-zA-Z0-9_]/g, '') || 'demo';
  currentUser = cleaned.slice(0, 30);
  localStorage.setItem('cf_user', currentUser);
  return currentUser;
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-User', getUser());
  const res = await fetch('/api/' + path.replace(/^\/+/, ''), { ...options, headers });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = data?.detail
      ? typeof data.detail === 'string'
        ? data.detail
        : JSON.stringify(data.detail)
      : res.statusText;
    throw new Error(detail || 'Request failed');
  }
  return data as T;
}
