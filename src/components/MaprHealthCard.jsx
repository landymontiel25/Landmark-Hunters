import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { fetchMaprHealth, runLiveSparkTest } from '../lib/maprHealth';
import './MaprHealthCard.css';

// The Test tab's "Mapr provider" card (owner, 2026-12-29). Only rendered
// inside the Test tab (OnboardingLab, behind TestTabGuard); the server
// checks the account again on every call (api/mapr-health.js). Shows which
// provider Mapr chat runs on now (Muse Spark or Claude) and its models,
// whether the switch and key are set (never the key), Spark's last
// recorded failure (status, message, time) and last success, and a "Run
// live Spark test" button that makes one tiny Spark call and shows the
// answer and how long it took. Spark failing in chat still falls back to
// Claude in the same reply; this card is how that becomes visible.

const PROVIDER_NAMES = { spark: 'Muse Spark', claude: 'Claude' };

// Claude runs two models, picked per message; Spark runs one.
const modelLine = (d) => {
  const models = Array.isArray(d.models) && d.models.length ? d.models : [d.model].filter(Boolean);
  return models.length > 1 ? `${models.join(' or ')}, chosen per message` : models[0] || '';
};

const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
};

export default function MaprHealthCard() {
  const titleId = useId();
  const alive = useRef(true);
  const [health, setHealth] = useState({ state: 'loading', data: null, error: '' });
  const [live, setLive] = useState({ state: 'idle', result: null, error: '' });

  const apply = useCallback((r) => {
    if (!alive.current) return;
    if (r.ok) setHealth({ state: 'ready', data: r.body, error: '' });
    else setHealth({ state: 'failed', data: null, error: r.body?.error || `Could not load the provider (${r.status}).` });
  }, []);

  // The first read starts in 'loading' already; Refresh and Try again set it.
  const load = () => {
    setHealth((h) => ({ ...h, state: 'loading', error: '' }));
    fetchMaprHealth().then(apply);
  };

  useEffect(() => {
    alive.current = true;
    fetchMaprHealth().then(apply);
    return () => {
      alive.current = false;
    };
  }, [apply]);

  const runLive = async () => {
    setLive({ state: 'running', result: null, error: '' });
    const r = await runLiveSparkTest();
    if (!alive.current) return;
    if (r.ok) setLive({ state: r.body?.ok ? 'passed' : 'failed', result: r.body, error: '' });
    else setLive({ state: 'failed', result: null, error: r.body?.error || `The test could not run (${r.status}).` });
  };

  const d = health.data;
  const err = d?.lastSparkError;

  return (
    <section className="mhc" aria-labelledby={titleId}>
      <h1 id={titleId} className="mhc-title">
        Mapr provider
      </h1>
      <p className="mhc-sub">Which AI Mapr chat runs on right now. When Muse Spark fails, Mapr answers with Claude in the same reply.</p>

      {health.state === 'loading' && !d && (
        <p className="mhc-meta" role="status">
          Checking the provider...
        </p>
      )}
      {health.state === 'failed' && (
        <>
          <p className="mhc-error" role="alert">
            {health.error}
          </p>
          <button type="button" className="mhc-btn" onClick={load}>
            Try again
          </button>
        </>
      )}

      {d && (
        <dl className="mhc-list">
          <div className="mhc-row">
            <dt>Provider</dt>
            <dd data-testid="mhc-provider">{PROVIDER_NAMES[d.provider] || d.provider}</dd>
          </div>
          <div className="mhc-row">
            <dt>Model</dt>
            <dd data-testid="mhc-model">{modelLine(d)}</dd>
          </div>
          <div className="mhc-row">
            <dt>MAPR_PROVIDER</dt>
            <dd>{d.rawProviderSet ? 'Set' : 'Not set'}</dd>
          </div>
          <div className="mhc-row">
            <dt>MODEL_API_KEY</dt>
            <dd>{d.keyPresent ? 'Set' : 'Not set'}</dd>
          </div>
          <div className="mhc-row">
            <dt>Last Spark success</dt>
            <dd>{when(d.lastSparkSuccessAt) || 'None recorded'}</dd>
          </div>
        </dl>
      )}

      {d && (
        <>
          <h2 className="mhc-h2">Last Spark error</h2>
          {d.diagnosticsRead === false ? (
            <p className="mhc-meta">Could not read the error record. Try again later.</p>
          ) : err ? (
            <div className="mhc-err-block" data-testid="mhc-last-error">
              <p className="mhc-strong">Status {err.status || 'none (no answer)'}</p>
              <p className="mhc-msg">{err.message || 'No message.'}</p>
              {when(err.at) && <p className="mhc-meta">{when(err.at)}</p>}
            </div>
          ) : (
            <p className="mhc-meta">No Spark errors recorded</p>
          )}
          <div className="mhc-actions">
            <button type="button" className="mhc-btn" onClick={load} disabled={health.state === 'loading'}>
              {health.state === 'loading' ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </>
      )}

      <h2 className="mhc-h2">Live check</h2>
      <p className="mhc-meta">One short Muse Spark call that asks for OK. Up to 5 every 10 minutes.</p>
      <button type="button" className="mhc-btn mhc-primary" onClick={runLive} disabled={live.state === 'running'} aria-busy={live.state === 'running'}>
        {live.state === 'running' ? 'Testing Spark...' : 'Run live Spark test'}
      </button>
      {live.state === 'passed' && (
        <p className="mhc-done" role="status" data-testid="mhc-live-result">
          Spark answered in {live.result.latencyMs} ms: {live.result.text || '(empty answer)'}
        </p>
      )}
      {live.state === 'failed' && (
        <p className="mhc-error" role="alert" data-testid="mhc-live-result">
          {live.result ? `Spark failed${live.result.status ? ` (${live.result.status})` : ''} after ${live.result.latencyMs} ms: ${live.result.error}` : live.error}
        </p>
      )}
    </section>
  );
}
