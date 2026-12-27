import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { PICKABLE_REGIONS, getRegion } from '../data/regions';
import { GLOBAL_GUIDE_ID, GLOBAL_GUIDE_NAME, isGlobalGuideId } from '../data/cityGuides';
import { useLiveCityGuides } from '../lib/liveCityGuides';
import { checkPdfFile, deleteUpload, formatSize, GUIDE_TYPE_LABELS, PDF_LIMIT_TEXT, postGuide, refreshToken, startGuideUpload } from '../lib/guideDropper';
import './PdfDropper.css';

// PDF DROPPER (owner, 2026-12-25): the Test tab section where the owner and
// his dad publish a PDF guide to a city, or to Global/World when it is not
// for one city (2026-12-26; it then lands on the Guides Global/World tab). Only rendered inside the Test tab
// (OnboardingLab, behind TestTabGuard); the server checks the account again
// on every call (api/_lib/guideDropper.js). The flow:
//   1. Drop a PDF or "Choose a PDF" (on iPhone that opens Files). Not a PDF
//      or over 25 MB: a plain message, nothing uploaded.
//   2. Upload with a progress bar, Cancel, and Retry when the connection
//      drops or nothing moves for 45 s (never a silent hang).
//   3. "Mapr is reading it..." (api/guide-analyze.js), then a preview with
//      City, Title and Guide type to check. An unsure city stays empty with
//      Mapr's question, and Publish waits until one is picked. A live guide
//      that looks the same needs "Publish anyway".
//   4. Publish (api/guide-publish.js) or Discard. Nothing goes live until
//      Publish is pressed.
// Below it, "Live guides" by city, each with Replace and Remove behind a
// confirm step. Docs: docs/guides.md.

const CITIES = [...PICKABLE_REGIONS].sort((a, b) => a.name.localeCompare(b.name));
const cityName = (id) => (isGlobalGuideId(id) ? GLOBAL_GUIDE_NAME : getRegion(id)?.name || id);
const titleOk = (t) => {
  const n = String(t || '').replace(/\s+/g, ' ').trim().length;
  return n >= 3 && n <= 80;
};
// "Miami_City_Guide-2026.pdf" -> "Miami City Guide 2026", a starting title.
const titleFromName = (name) =>
  String(name || '')
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

const UPLOAD_FAILED = "The upload didn't finish. Check your connection, then Retry.";
const STALLED = 'The upload stopped moving. Check your connection, then Retry.';

export default function PdfDropper() {
  const { user } = useAuth();
  const live = useLiveCityGuides();
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const ctlRef = useRef(null);
  const ids = { title: useId(), city: useId(), type: useId(), live: useId() };
  const [step, setStep] = useState('idle');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState('');
  const [path, setPath] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [form, setForm] = useState({ cityId: '', title: '', type: 'city' });
  const [duplicates, setDuplicates] = useState([]);
  const [published, setPublished] = useState(null);
  const [replace, setReplaceState] = useState(null);
  // The upload and read finish later: they read the target from here, never
  // from a stale render.
  const replaceRef = useRef(null);
  const setReplace = (g) => {
    replaceRef.current = g;
    setReplaceState(g);
  };
  const [confirm, setConfirm] = useState(null);
  const [rowBusy, setRowBusy] = useState('');
  const [rowError, setRowError] = useState('');
  const [dragging, setDragging] = useState(false);

  // Leaving the Test tab mid-upload stops it.
  useEffect(() => () => ctlRef.current?.cancel(), []);

  const busy = ['uploading', 'stalled', 'reading', 'publishing'].includes(step);

  const reset = (msg = '') => {
    ctlRef.current = null;
    fileRef.current = null;
    setStep('idle');
    setProgress(0);
    setPath('');
    setAnalysis(null);
    setDuplicates([]);
    setError(msg);
  };

  const analyze = async (uploadPath) => {
    setStep('reading');
    setError('');
    const r = await postGuide('guide-analyze', { uploadPath });
    if (!r.ok) {
      setError(r.body?.error || "Mapr couldn't read it. Try again.");
      // A file the server refused (not a PDF, locked, damaged) can't be
      // retried, only discarded.
      setStep(r.status === 400 ? 'refused' : 'read-failed');
      return;
    }
    const a = r.body || {};
    const target = replaceRef.current;
    setAnalysis(a);
    setForm(
      target
        ? { cityId: target.cityId, title: target.title, type: target.type }
        : { cityId: a.cityId || '', title: a.title || titleFromName(fileRef.current?.name), type: ['city', 'ski', 'other'].includes(a.type) ? a.type : 'other' }
    );
    setDuplicates((a.duplicates || []).filter((d) => d.guideId !== target?.guideId));
    setStep('preview');
  };

  const upload = (file, { retried = false } = {}) => {
    setStep('uploading');
    setProgress(0);
    setError('');
    const ctl = startGuideUpload(file, user.uid, {
      progress: setProgress,
      stalled: () => {
        setStep('stalled');
        setError(STALLED);
      },
      resumed: () => {
        setStep('uploading');
        setError('');
      },
    });
    ctlRef.current = ctl;
    setPath(ctl.path);
    ctl.done.then(
      (p) => ctlRef.current === ctl && analyze(p),
      async (err) => {
        if (ctlRef.current !== ctl) return;
        if (err?.code === 'canceled') return reset('Upload canceled. Nothing was saved.');
        // The testTab claim may not be on this ID token yet: refresh it once.
        if (err?.code === 'storage/unauthorized' && !retried) {
          await refreshToken();
          return upload(file, { retried: true });
        }
        setStep('upload-failed');
        setError(err?.code === 'storage/unauthorized' ? "This account can't upload guides." : UPLOAD_FAILED);
      }
    );
  };

  const onFiles = async (files) => {
    if (busy || !user?.uid) return;
    const file = files?.[0];
    if (!file) return;
    setPublished(null);
    const msg = await checkPdfFile(file);
    if (msg) {
      setError(msg);
      setStep('idle');
      return;
    }
    fileRef.current = file;
    setFileName(file.name || 'Guide.pdf');
    upload(file);
  };

  const retry = () => {
    if (step === 'stalled' && ctlRef.current?.retry()) return;
    ctlRef.current?.cancel();
    ctlRef.current = null;
    if (step === 'read-failed' && path) return analyze(path);
    if (fileRef.current) upload(fileRef.current);
  };

  const cancelUpload = () => {
    const ctl = ctlRef.current;
    if (!ctl) return reset();
    ctl.cancel();
  };

  const discard = async () => {
    if (path) await deleteUpload(path);
    setReplace(null);
    reset();
  };

  const canPublish = step === 'preview' && !!form.cityId && titleOk(form.title) && !!GUIDE_TYPE_LABELS[form.type];

  const publish = async () => {
    if (!canPublish) return;
    setStep('publishing');
    setError('');
    const r = await postGuide('guide-publish', {
      uploadPath: path,
      cityId: form.cityId,
      title: form.title.replace(/\s+/g, ' ').trim(),
      type: form.type,
      ...(replaceRef.current ? { replaceGuideId: replaceRef.current.guideId } : {}),
      ...(duplicates.length ? { confirmDuplicate: true } : {}),
    });
    if (r.status === 409 && r.body?.code === 'duplicate') {
      setDuplicates(r.body.duplicates || []);
      setStep('preview');
      setError('A live guide looks the same. Check it below.');
      return;
    }
    if (!r.ok) {
      setStep('preview');
      setError(r.body?.error || "Couldn't publish. Try again.");
      return;
    }
    setPublished(r.body);
    setReplace(null);
    reset();
    setStep('published');
  };

  const startReplace = (g) => {
    setConfirm(null);
    setReplace(g);
    setPublished(null);
    setError('');
    inputRef.current?.click();
  };

  const removeLive = async (g) => {
    setRowBusy(g.guideId);
    setRowError('');
    const r = await postGuide('guide-remove', { guideId: g.guideId });
    setRowBusy('');
    setConfirm(null);
    if (!r.ok) setRowError(r.body?.error || `Couldn't remove ${g.title}. Try again.`);
  };

  const byCity = new Map();
  for (const g of live) byCity.set(g.cityId, [...(byCity.get(g.cityId) || []), g]);
  const cityGroups = [...byCity.entries()].sort((a, b) => cityName(a[0]).localeCompare(cityName(b[0])));
  const showDrop = !['preview', 'publishing', 'reading', 'read-failed', 'refused'].includes(step);

  return (
    <section className="pdfd" aria-labelledby={`${ids.live}-h`}>
      <h1 id={`${ids.live}-h`} className="pdfd-title">
        PDF DROPPER
      </h1>
      <p className="pdfd-sub">Publish a PDF guide to a city, or to Global/World. It shows in Guides and Mapr reads it.</p>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="pdfd-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {replace && step !== 'published' && (
        <div className="pdfd-replacing">
          <p>
            Replacing <strong>{replace.title}</strong> ({cityName(replace.cityId)})
          </p>
          {!busy && step !== 'preview' && (
            <button type="button" className="pdfd-btn" onClick={() => setReplace(null)}>
              Stop replacing
            </button>
          )}
        </div>
      )}

      {showDrop && (
        <div
          className={`pdfd-drop ${dragging ? 'is-over' : ''}`.trim()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFiles(e.dataTransfer?.files);
          }}
        >
          {step === 'uploading' || step === 'stalled' || step === 'upload-failed' ? (
            <>
              <p className="pdfd-file">{fileName}</p>
              <div className="pdfd-bar" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                <span style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <p className="pdfd-meta">{step === 'uploading' ? `Uploading ${Math.round(progress * 100)}%` : 'Upload stopped'}</p>
              <div className="pdfd-row">
                {step !== 'uploading' && (
                  <button type="button" className="pdfd-btn" onClick={retry}>
                    Retry
                  </button>
                )}
                <button type="button" className="pdfd-btn" onClick={step === 'upload-failed' ? discard : cancelUpload}>
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="pdfd-drop-text">Drop a PDF here</p>
              <button type="button" className="pdfd-btn" onClick={() => inputRef.current?.click()} disabled={!user?.uid}>
                Choose a PDF
              </button>
              <p className="pdfd-meta">{PDF_LIMIT_TEXT}</p>
            </>
          )}
        </div>
      )}

      {step === 'reading' && (
        <p className="pdfd-mapr" role="status">
          Mapr is reading it...
        </p>
      )}

      {error && (
        <p className="pdfd-error" role="alert">
          {error}
        </p>
      )}

      {(step === 'read-failed' || step === 'refused') && (
        <div className="pdfd-row">
          {step === 'read-failed' && (
            <button type="button" className="pdfd-btn" onClick={retry}>
              Retry
            </button>
          )}
          <button type="button" className="pdfd-btn" onClick={discard}>
            Discard
          </button>
        </div>
      )}

      {step === 'published' && published && (
        <p className="pdfd-done" role="status">
          Published {published.title} under {cityName(published.cityId)}.
        </p>
      )}

      {(step === 'preview' || step === 'publishing') && analysis && (
        <form
          className="pdfd-preview"
          onSubmit={(e) => {
            e.preventDefault();
            publish();
          }}
        >
          <label className="pdfd-label" htmlFor={ids.city}>
            City or Global/World
          </label>
          {!form.cityId && analysis.question && <p className="pdfd-mapr">{analysis.question}</p>}
          {analysis.cityId && analysis.cityReason && !replace && <p className="pdfd-meta">Mapr: {analysis.cityReason}</p>}
          <select
            id={ids.city}
            className="pdfd-field"
            value={form.cityId}
            onChange={(e) => setForm((f) => ({ ...f, cityId: e.target.value }))}
            disabled={step === 'publishing'}
            required
          >
            <option value="">Choose a city or Global/World</option>
            <option value={GLOBAL_GUIDE_ID}>{GLOBAL_GUIDE_NAME}</option>
            {CITIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="pdfd-label" htmlFor={ids.title}>
            Title
          </label>
          <input
            id={ids.title}
            className="pdfd-field"
            value={form.title}
            maxLength={80}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            disabled={step === 'publishing'}
            required
          />
          {!titleOk(form.title) && <p className="pdfd-meta">3 to 80 characters</p>}

          <label className="pdfd-label" htmlFor={ids.type}>
            Guide type
          </label>
          <select id={ids.type} className="pdfd-field" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))} disabled={step === 'publishing'}>
            {Object.entries(GUIDE_TYPE_LABELS).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>

          <p className="pdfd-facts">
            {analysis.pageCount} {analysis.pageCount === 1 ? 'page' : 'pages'} · {formatSize(analysis.sizeBytes)}
          </p>

          {duplicates.length > 0 && (
            <div className="pdfd-dupes" role="alert">
              <p>A live guide looks the same:</p>
              <ul>
                {duplicates.map((d) => (
                  <li key={d.guideId}>
                    {d.title} ({cityName(d.cityId)}), {d.reason === 'same-file' ? 'the same file' : 'the same title'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pdfd-row">
            <button type="submit" className="pdfd-btn pdfd-primary" disabled={!canPublish}>
              {step === 'publishing' ? 'Publishing...' : duplicates.length ? 'Publish anyway' : 'Publish'}
            </button>
            <button type="button" className="pdfd-btn" onClick={discard} disabled={step === 'publishing'}>
              Discard
            </button>
          </div>
        </form>
      )}

      <h2 className="pdfd-h2">Live guides</h2>
      {cityGroups.length === 0 && <p className="pdfd-meta">No published guides yet.</p>}
      {rowError && (
        <p className="pdfd-error" role="alert">
          {rowError}
        </p>
      )}
      {cityGroups.map(([cityId, list]) => (
        <div key={cityId} className="pdfd-city">
          <h3 className="pdfd-city-name">{cityName(cityId)}</h3>
          <ul className="pdfd-list">
            {list.map((g) => (
              <li key={g.guideId} className="pdfd-item">
                <p className="pdfd-item-title">{g.title}</p>
                <p className="pdfd-meta">
                  {GUIDE_TYPE_LABELS[g.type]}
                  {g.pageCount ? ` · ${g.pageCount} pages` : ''}
                  {g.sizeBytes ? ` · ${formatSize(g.sizeBytes)}` : ''}
                </p>
                {confirm?.guide.guideId === g.guideId ? (
                  <div className="pdfd-confirm">
                    <p>{confirm.kind === 'remove' ? `Remove ${g.title}? It leaves Guides now and Mapr within minutes.` : `Replace ${g.title} with a new PDF?`}</p>
                    <div className="pdfd-row">
                      {confirm.kind === 'remove' ? (
                        <button type="button" className="pdfd-btn" onClick={() => removeLive(g)} disabled={rowBusy === g.guideId}>
                          {rowBusy === g.guideId ? 'Removing...' : 'Remove'}
                        </button>
                      ) : (
                        <button type="button" className="pdfd-btn" onClick={() => startReplace(g)}>
                          Choose the new PDF
                        </button>
                      )}
                      <button type="button" className="pdfd-btn" onClick={() => setConfirm(null)} disabled={rowBusy === g.guideId}>
                        Keep it
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pdfd-row">
                    <button type="button" className="pdfd-btn" onClick={() => setConfirm({ kind: 'replace', guide: g })} disabled={busy || step === 'preview'}>
                      Replace
                    </button>
                    <button type="button" className="pdfd-btn" onClick={() => setConfirm({ kind: 'remove', guide: g })} disabled={!!rowBusy}>
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
