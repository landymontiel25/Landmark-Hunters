'use client';
import { useCallback, useEffect, useState } from 'react';
import { Page } from '@/components/Page';
import { TrendChart } from '@/components/Chart';
import { ListenerError } from '@/components/AlertBanner';
import { useTipMetrics } from '@/lib/listeners';
import type { LandmarkQueueRow, ReportQueueRow, TipQueueRow } from '@/lib/types';

// Tips waiting for the owner (docs/discovery-network-plan.md, Phase 1):
// held by the word filter, reported, or withdrawn by their author after
// reports. Each decision goes to the app's api/admin-jobs.js through this
// dashboard's server (app/api/jobs), never from the browser to Firestore.

const STATUS_LABEL: Record<string, string> = { held: 'Held by the filter', live: 'Reported', withdrawn: 'Withdrawn after reports' };
const DECISIONS = [
  { id: 'approve', label: 'Approve', help: 'Live again; reports start over. A withdrawn tip is deleted (after a prompt) so its author can post again.' },
  { id: 'remove', label: 'Remove', help: 'Hidden for good, photo deleted; its author cannot post at that place again.' },
  { id: 'clear', label: 'Delete', help: 'Gone for good with its marks; its author may post there again.' },
] as const;

const KIND_LABEL: Record<string, string> = {
  review: 'Rating comment',
  photo: 'Rating photos',
  'place-photo': "A place's shared picture",
  reply: 'Reply',
  'reply-held': 'Reply',
  tip: 'Tip',
  landmark: 'Added landmark',
  profile: 'Profile',
  itinerary: 'Shared itinerary',
};
const REPORT_DECISIONS = [
  { id: 'dismiss', label: 'Dismiss', help: 'Nothing wrong: reports close, and anything they or the word filter hid comes back (a held reply is posted).' },
  { id: 'remove', label: 'Remove content', help: 'The reported text or photos go (a rating keeps its score). A tip or landmark goes the way its own queue removes it.' },
  { id: 'eject', label: 'Eject user', help: 'Disables the account behind it: it cannot sign in again. Remove the content too if it should go.' },
] as const;

async function job(action: string, extra: Record<string, string | null> = {}) {
  const r = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Failed (${r.status}).`);
  return body;
}

// The moderation queue (the app's docs/moderation.md): every report from the
// app (comments, replies, photos, tips, added landmarks, profiles, shared
// itineraries) and every rating or reply the word filter held. A new one
// also sends an alert (ALERT_WEBHOOK_URL); each should be decided within 24
// hours. Never shows who reported.
function ReportsQueue() {
  const [rows, setRows] = useState<ReportQueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const out = await job('reports-queue');
      setRows(out.rows || []);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const decide = async (row: ReportQueueRow, decision: string) => {
    const asks: Record<string, string> = {
      remove: `Remove this ${KIND_LABEL[row.kind]?.toLowerCase() || 'content'} for good?`,
      eject: 'Eject this account? It is disabled and cannot sign in again.',
    };
    if (asks[decision] && !window.confirm(asks[decision])) return;
    setBusy(`${row.key}:${decision}`);
    try {
      await job('report-decide', { kind: row.kind, targetId: row.targetId, decision });
      setRows((list) => (list || []).filter((x) => x.key !== row.key));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="space-y-3" aria-label="Reports">
      <h2 className="font-medium">Reports{rows?.length ? ` (${rows.length})` : ''}</h2>
      {error && (
        <p role="alert" className="text-sm" style={{ color: 'var(--danger, #b00020)' }}>
          {error}
        </p>
      )}
      {rows == null && !error && <p className="text-sm muted">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm muted">No open reports.</p>}
      {(rows || []).map((row) => (
        <section key={row.key} className="card p-4 space-y-2" aria-label={`${KIND_LABEL[row.kind] || row.kind} report`}>
          <div className="flex flex-wrap gap-2 items-baseline justify-between">
            <p className="font-medium">
              {KIND_LABEL[row.kind] || row.kind}
              {row.held ? ' · held by the word filter' : ''}
              {row.reportCount ? ` · ${row.reportCount} report${row.reportCount === 1 ? '' : 's'}` : ''}
            </p>
            <p className="text-xs muted">
              {row.label ? `${row.label} · ` : ''}
              {row.region ? `${row.region} · ` : ''}
              by {row.ownerUid || 'unknown'}
              {row.firstAt ? ` · since ${new Date(row.firstAt).toLocaleString()}` : ''}
            </p>
          </div>
          <p className="text-sm whitespace-pre-wrap break-words">{row.text || <span className="muted">(no text)</span>}</p>
          {row.photoURLs.length > 0 && (
            <p className="text-xs">
              {row.photoURLs.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="underline" style={{ marginRight: 8 }}>
                  View photo {i + 1}
                </a>
              ))}
            </p>
          )}
          {row.reasons.length > 0 && <p className="text-xs muted">Reasons: {row.reasons.join(', ')}</p>}
          <div className="flex flex-wrap gap-2">
            {REPORT_DECISIONS.map((d) => (
              <button key={d.id} type="button" className={`btn${d.id === 'dismiss' ? ' btn-primary' : ''}`} title={d.help} disabled={!!busy} onClick={() => decide(row, d.id)}>
                {busy === `${row.key}:${d.id}` ? 'Saving…' : d.label}
              </button>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}

// User-added landmarks waiting for approval (anti-farming item 6). Until one
// is approved only its submitter sees it, and a check-in there can't be
// verified or paid.
function LandmarkQueue() {
  const [rows, setRows] = useState<LandmarkQueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const out = await job('landmarks-queue');
      setRows(out.rows || []);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const decide = async (row: LandmarkQueueRow, decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !window.confirm(`Reject ${row.name}? It stays hidden from everyone but its submitter.`)) return;
    setBusy(`${row.id}:${decision}`);
    try {
      await job('landmark-moderate', { landmarkId: row.id, decision });
      setRows((list) => (list || []).filter((x) => x.id !== row.id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="space-y-3" aria-label="Added landmarks waiting">
      <h2 className="font-medium">Added landmarks waiting</h2>
      {error && (
        <p role="alert" className="text-sm" style={{ color: 'var(--danger, #b00020)' }}>
          {error}
        </p>
      )}
      {rows == null && !error && <p className="text-sm muted">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm muted">No landmarks waiting.</p>}
      {(rows || []).map((row) => (
        <section key={row.id} className="card p-4 space-y-2" aria-label={row.name}>
          <div className="flex flex-wrap gap-2 items-baseline justify-between">
            <p className="font-medium">{row.name}</p>
            <p className="text-xs muted">
              {row.region} · {row.categories.join(', ') || 'no category'} · by {row.createdBy}
              {row.createdAt ? ` · ${new Date(row.createdAt).toLocaleString()}` : ''}
            </p>
          </div>
          {row.summary && <p className="text-sm">{row.summary}</p>}
          {row.flags && row.flags.length > 0 && <p className="text-xs">Word filter: {row.flags.join(', ')}</p>}
          <p className="text-xs muted">
            {row.lat != null && row.lng != null && (
              <a className="underline" href={`https://www.google.com/maps/search/?api=1&query=${row.lat},${row.lng}`} target="_blank" rel="noreferrer">
                {row.lat.toFixed(5)}, {row.lng.toFixed(5)}
              </a>
            )}
            {row.image && (
              <>
                {' · '}
                <a className="underline" href={row.image} target="_blank" rel="noreferrer">
                  View photo
                </a>
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => decide(row, 'approve')}>
              {busy === `${row.id}:approve` ? 'Saving…' : 'Approve'}
            </button>
            <button type="button" className="btn" disabled={!!busy} onClick={() => decide(row, 'reject')}>
              {busy === `${row.id}:reject` ? 'Saving…' : 'Reject'}
            </button>
          </div>
        </section>
      ))}
    </section>
  );
}

export default function Content() {
  const [rows, setRows] = useState<TipQueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const metrics = useTipMetrics(30);
  const latest = metrics.data?.[metrics.data.length - 1];

  const load = useCallback(async () => {
    try {
      const out = await job('tips-queue');
      setRows(out.rows || []);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const decide = async (row: TipQueueRow, decision: string) => {
    // Remove and Delete can't be undone, and neither can Approve on a
    // withdrawn tip (its author deleted it, so approving deletes it).
    const asks: Record<string, string> = {
      remove: 'Remove this tip for good? Its author can never post at this place again.',
      clear: 'Delete this tip for good?',
    };
    const ask = decision === 'approve' && row.status === 'withdrawn' ? 'Its author deleted this tip, so approving deletes it for good and lets them post here again. Go ahead?' : asks[decision];
    if (ask && !window.confirm(ask)) return;
    setBusy(`${row.id}:${decision}`);
    try {
      await job('tip-moderate', { tipId: row.id, decision, gen: row.gen ?? null });
      setError(null);
      setRows((list) => (list || []).filter((x) => x.id !== row.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page title="Content" subtitle="Reports and held text from the app, added landmarks, and tips held by the word filter, reported, or withdrawn after reports. Nothing here shows who reported.">
      <ListenerError error={metrics.error} />
      {latest && (
        <section className="card p-4" aria-label="Tips today">
          <p className="font-medium">Tips ({latest.date})</p>
          <p className="text-sm secondary mt-1">
            {latest.live} live on {latest.live_places} places · {latest.held} held · {latest.hidden} hidden by reports · {latest.withdrawn} withdrawn · {latest.removed} removed
          </p>
          <p className="text-xs muted mt-1">
            {latest.posted} posted that day · {latest.impressions} tip impressions · {latest.authors_30d} people with a live tip from the last 30 days · {latest.helpful_total} helpful, {latest.saved_total} saved
          </p>
          {Object.keys(latest.live_by_region || {}).length > 0 && (
            <p className="text-xs muted mt-1">
              Live by region: {Object.entries(latest.live_by_region).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}
            </p>
          )}
        </section>
      )}
      <TrendChart title="Live tips" data={(metrics.data || []) as unknown as Record<string, unknown>[]} series={[{ key: 'live', label: 'Live' }, { key: 'held', label: 'Held' }]} format={(v) => String(Math.round(v))} />
      {error && (
        <p role="alert" className="text-sm" style={{ color: 'var(--danger, #b00020)' }}>
          {error}
        </p>
      )}
      {rows == null && !error && <p className="text-sm muted">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm muted">Nothing waiting. </p>}
      <ReportsQueue />
      <LandmarkQueue />
      <div className="space-y-3">
        {(rows || []).map((row) => (
          <section key={row.id} className="card p-4 space-y-2" aria-label={`Tip by ${row.authorName || row.authorUid}`}>
            <div className="flex flex-wrap gap-2 items-baseline justify-between">
              <p className="font-medium">
                {STATUS_LABEL[row.status] || row.status}
                {row.hidden ? ' · hidden' : ''}
                {row.accountDeleted ? ' · account deleted' : ''}
              </p>
              <p className="text-xs muted">
                {row.landmarkName || row.landmarkId} ({row.region}) · by {row.authorName || row.authorUid}
                {row.createdAt ? ` · ${new Date(row.createdAt).toLocaleString()}` : ''}
              </p>
            </div>
            <p className="text-sm whitespace-pre-wrap break-words">{row.text || <span className="muted">(no text)</span>}</p>
            {row.photoURL && (
              <a href={row.photoURL} target="_blank" rel="noreferrer" className="text-xs underline">
                View photo
              </a>
            )}
            <p className="text-xs muted">
              {row.heldReasons.length ? `Filter: ${row.heldReasons.join(', ')}. ` : ''}
              {row.reportCount ? `${row.reportCount} report${row.reportCount === 1 ? '' : 's'}: ${row.reports.map((r) => r.reason).join(', ') || '(none open)'}` : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {DECISIONS.map((d) => (
                <button key={d.id} type="button" className={`btn${d.id === 'approve' ? ' btn-primary' : ''}`} title={d.help} disabled={!!busy} onClick={() => decide(row, d.id)}>
                  {busy === `${row.id}:${d.id}` ? 'Saving…' : d.label}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Page>
  );
}
