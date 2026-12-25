// The PDF DROPPER's client half (owner, 2026-12-25): a file is checked
// before anything goes up, and an upload never hangs silently (no bytes for
// STALL_MS pauses it and says so; Retry resumes it).
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('./firebase', () => ({ auth: null, storage: {} }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

const { checkPdfFile, formatSize, postGuide, startGuideUpload, uploadPathFor, MAX_PDF_BYTES } = await import('./guideDropper.js');

const pdfFile = (bytes = '%PDF-1.4 x', name = 'Guide.pdf', type = 'application/pdf') => new File([bytes], name, { type });

afterEach(() => vi.useRealTimers());

describe('checkPdfFile', () => {
  it('a real PDF passes', async () => expect(await checkPdfFile(pdfFile())).toBe(''));
  it('a non-PDF, a renamed non-PDF, an empty file and an oversized PDF are refused in plain words', async () => {
    expect(await checkPdfFile(pdfFile('hello', 'notes.txt', 'text/plain'))).toMatch(/isn't a PDF/);
    expect(await checkPdfFile(pdfFile('<html>', 'fake.pdf'))).toMatch(/isn't a PDF/);
    expect(await checkPdfFile(pdfFile('', 'empty.pdf'))).toMatch(/empty/);
    const big = pdfFile('%PDF-');
    Object.defineProperty(big, 'size', { value: MAX_PDF_BYTES + 1 });
    expect(await checkPdfFile(big)).toMatch(/25 MB/);
  });
  it('sizes read plainly', () => {
    expect(formatSize(3.4 * 1024 * 1024)).toBe('3.4 MB');
    expect(formatSize(820 * 1024)).toBe('820 KB');
  });
});

describe('startGuideUpload', () => {
  function fakeUpload() {
    const t = { handlers: null, snapshot: { state: 'running' }, paused: 0, resumed: 0, canceled: 0 };
    t.on = (_e, next, err, done) => (t.handlers = { next, err, done });
    t.pause = () => {
      t.paused++;
      t.snapshot.state = 'paused';
      return true;
    };
    t.resume = () => {
      t.resumed++;
      t.snapshot.state = 'running';
      return true;
    };
    t.cancel = () => {
      t.canceled++;
      t.handlers.err({ code: 'storage/canceled' });
      return true;
    };
    return t;
  }

  it('uploads to guide_uploads/{uid}/{id}.pdf as application/pdf, reports progress, resolves with the path', async () => {
    const task = fakeUpload();
    const seen = [];
    const upload = vi.fn(() => task);
    const ctl = startGuideUpload(pdfFile(), 'dad', { progress: (p) => seen.push(p) }, { upload, refOf: (p) => p });
    expect(ctl.path).toMatch(/^guide_uploads\/dad\/[A-Za-z0-9_-]+\.pdf$/);
    expect(upload.mock.calls[0][0]).toBe(ctl.path);
    expect(upload.mock.calls[0][2]).toEqual({ contentType: 'application/pdf' });
    task.handlers.next({ state: 'running', bytesTransferred: 5, totalBytes: 10 });
    task.handlers.done();
    expect(seen).toEqual([0.5]);
    await expect(ctl.done).resolves.toBe(ctl.path);
  });

  it('no bytes for the stall time: paused and told, Retry resumes the same upload', async () => {
    vi.useFakeTimers();
    let now = 0;
    const task = fakeUpload();
    const stalled = vi.fn();
    const resumed = vi.fn();
    const ctl = startGuideUpload(pdfFile(), 'dad', { stalled, resumed }, { upload: () => task, refOf: (p) => p, stallMs: 1000, now: () => now });
    now = 1500;
    vi.advanceTimersByTime(1000);
    expect(stalled).toHaveBeenCalledTimes(1);
    expect(task.paused).toBe(1);
    expect(ctl.retry()).toBe(true);
    expect(task.resumed).toBe(1);
    expect(resumed).toHaveBeenCalled();
    ctl.cancel();
    await expect(ctl.done).rejects.toEqual({ code: 'canceled' });
  });

  it('a failed upload rejects with its code, and retry() says it must start again', async () => {
    const task = fakeUpload();
    const ctl = startGuideUpload(pdfFile(), 'dad', {}, { upload: () => task, refOf: (p) => p });
    task.snapshot.state = 'error';
    task.handlers.err({ code: 'storage/retry-limit-exceeded' });
    await expect(ctl.done).rejects.toEqual({ code: 'storage/retry-limit-exceeded' });
    expect(ctl.retry()).toBe(false);
  });

  it('upload ids are safe file names', () => expect(uploadPathFor('u1', 'a-b_c')).toBe('guide_uploads/u1/a-b_c.pdf'));
});

describe('postGuide', () => {
  it('posts JSON with the sign-in and returns the HTTP answer without throwing', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: 'nope' }), { status: 403 }));
    const r = await postGuide('guide-remove', { guideId: 'g_1' }, { fetchImpl });
    expect(r).toEqual({ ok: false, status: 403, body: { error: 'nope' } });
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/guide-remove');
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer t');
  });
  it('a timeout is a plain message, never a hang', async () => {
    const fetchImpl = (_u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('a'), { name: 'AbortError' }))));
    const r = await postGuide('guide-analyze', {}, { fetchImpl, timeoutMs: 10 });
    expect(r.status).toBe(0);
    expect(r.body.error).toMatch(/too long/);
  });
});
