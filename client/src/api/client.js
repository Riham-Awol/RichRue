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
  if (res.status === 413 && !data.error) data.error = 'This upload is too large for the server. Use smaller files (under 4 MB in total) or fewer at a time.';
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

/**
 * Downscale photos/screenshots in the browser before upload: keeps text readable (long side ≤ maxSide px)
 * while staying well under hosting request limits. Small images are sent unchanged.
 */
export async function shrinkImage(file, { maxSide = 2000, quality = 0.88 } = {}) {
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size <= 700 * 1024) { bmp.close?.(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/** Shrinks a set of images so that together they fit in one request (default budget 3.8 MB). */
export async function shrinkImages(files, budget = 3.8 * 1024 * 1024) {
  let out = await Promise.all(files.map((f) => shrinkImage(f)));
  if (out.reduce((n, f) => n + f.size, 0) > budget) out = await Promise.all(files.map((f) => shrinkImage(f, { maxSide: 1500, quality: 0.8 })));
  return out;
}
