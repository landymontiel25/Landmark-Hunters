import { ref, uploadBytesResumable, deleteObject } from 'firebase/storage';
import { auth, storage } from './firebase';
import { API_BASE } from './apiBase';
import { aiFetch, isAiConsentError } from './aiConsent';
import { authHeaders } from './apiAuth';

// The Test tab's PDF DROPPER (owner, 2026-12-25; docs/guides.md): the
// client half. Checks a file before anything is uploaded, uploads it to
// guide_uploads/{uid}/{uploadId}.pdf with a progress bar that can't hang
// silently, and calls the three server routes (api/guide-analyze.js,
// api/guide-publish.js, api/guide-remove.js). The server checks it all
// again; nothing here is trusted.

export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const PDF_LIMIT_TEXT = 'PDF only, up to 25 MB';
// No bytes moved for this long: the upload is paused and says so, with Retry.
export const STALL_MS = 45_000;
// Mapr's read can take a while on a long PDF; the server allows 60 s.
export const API_TIMEOUT_MS = 75_000;

export const GUIDE_TYPE_LABELS = { city: 'City guide', ski: 'Ski guide', other: 'Other downloadable' };

// "3.4 MB", "820 KB".
export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// A plain message when the file can't go up, or '' when it can. Reads the
// first bytes, so a file merely named .pdf is caught too.
export async function checkPdfFile(file) {
  if (!file) return 'Choose a PDF.';
  const named = /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
  if (!named) return "That isn't a PDF. Choose a PDF file.";
  if (file.size > MAX_PDF_BYTES) return `That PDF is ${formatSize(file.size)}. The limit is 25 MB.`;
  if (file.size === 0) return 'That file is empty.';
  try {
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...head) !== '%PDF-') return "That isn't a PDF. Choose a PDF file.";
  } catch {
    /* can't peek: the server checks the header anyway */
  }
  return '';
}

const newUploadId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`).replace(/[^A-Za-z0-9_-]/g, '');
export const uploadPathFor = (uid, uploadId = newUploadId()) => `guide_uploads/${uid}/${uploadId}.pdf`;

/**
 * Starts one upload. Returns a controller:
 *   path, cancel(), retry() (resumes a paused upload, else starts again),
 *   done: Promise<path> that rejects with { code } ('canceled' or a
 *   storage error).
 * on.progress(fraction), on.stalled() when no bytes moved for STALL_MS (the
 * upload is paused, never left hanging), on.resumed().
 */
export function startGuideUpload(file, uid, on = {}, { upload = uploadBytesResumable, refOf = (p) => ref(storage, p), stallMs = STALL_MS, now = () => Date.now() } = {}) {
  const path = uploadPathFor(uid);
  let task = null;
  let timer = null;
  let last = now();
  let settle;
  const done = new Promise((resolve, reject) => {
    settle = { resolve, reject };
  });
  const stopWatch = () => {
    clearInterval(timer);
    timer = null;
  };
  const watch = () => {
    stopWatch();
    last = now();
    timer = setInterval(() => {
      if (now() - last < stallMs) return;
      stopWatch();
      try {
        task?.pause();
      } catch {
        /* already stopped */
      }
      on.stalled?.();
    }, Math.min(5000, stallMs));
  };
  const begin = () => {
    task = upload(refOf(path), file, { contentType: 'application/pdf' });
    watch();
    task.on(
      'state_changed',
      (snap) => {
        if (snap.state === 'running') last = now();
        on.progress?.(snap.totalBytes ? snap.bytesTransferred / snap.totalBytes : 0);
      },
      (err) => {
        stopWatch();
        settle.reject({ code: err?.code === 'storage/canceled' ? 'canceled' : err?.code || 'failed' });
      },
      () => {
        stopWatch();
        settle.resolve(path);
      }
    );
  };
  begin();
  return {
    path,
    done,
    cancel() {
      stopWatch();
      try {
        task?.cancel();
      } catch {
        /* already finished */
      }
    },
    retry() {
      if (task?.snapshot?.state === 'paused' && task.resume()) {
        watch();
        on.resumed?.();
        return true;
      }
      return false;
    },
  };
}

// Discard: the dropped file goes (the server deletes it on publish anyway).
export async function deleteUpload(path, { del = (p) => deleteObject(ref(storage, p)) } = {}) {
  try {
    await del(path);
  } catch {
    /* already gone, or offline: harmless, the folder is the uploader's own */
  }
}

// A fresh ID token, so Storage sees the testTab claim right after
// api/test-access.js put it on the account.
export const refreshToken = () => auth?.currentUser?.getIdToken(true).catch(() => {});

// POSTs to a guide route. Resolves { ok, status, body }; never throws for an
// HTTP error. A timeout or no connection: { ok: false, status: 0 }.
export async function postGuide(route, payload, { fetchImpl = (...a) => fetch(...a), timeoutMs = API_TIMEOUT_MS } = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await aiFetch(`${API_BASE}/api/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(payload || {}),
      ...(ctl ? { signal: ctl.signal } : {}),
    }, { fetchImpl });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  } catch (e) {
    // Mapr AI off (aiConsent.js): nothing was sent.
    if (isAiConsentError(e)) return { ok: false, status: 403, body: { code: e.code, error: e.userMessage } };
    return { ok: false, status: 0, body: { error: e?.name === 'AbortError' ? 'That took too long. Check your connection and try again.' : 'No connection. Check your connection and try again.' } };
  } finally {
    if (t) clearTimeout(t);
  }
}
