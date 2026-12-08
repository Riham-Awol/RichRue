// Small fetch wrapper. Cookies carry the session; the custom header is the CSRF guard.
export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = { 'X-Requested-With': 'ApplyMate' };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin' });
  } catch {
    throw new Error('Cannot reach the ApplyMate server. Is it running?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || `Request failed (${res.status})`);
    e.status = res.status;
    e.data = data;
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('applymate:unauthorized'));
    throw e;
  }
  return data;
}

export const docDownload = (id, format) => `/api/documents/${id}/download?format=${format}`;
export const fileUrl = (id) => `/api/files/${id}`;

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
}
