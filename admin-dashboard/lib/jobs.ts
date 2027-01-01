// The Tools page's buttons and the Content page's tip decisions, forwarded
// by app/api/jobs/route.ts to the main app's api/admin-jobs.js with
// ADMIN_JOBS_SECRET (server to server; the secret never reaches the
// browser). Only these actions, and their checked fields, pass through.
export const JOB_ACTIONS = ['mapr-run', 'refresh', 'photo-bonus-backfill', 'tips-queue', 'tip-moderate', 'landmarks-queue', 'landmark-moderate', 'reports-queue', 'report-decide', 'delete-account-on-request'] as const;
export type JobAction = (typeof JOB_ACTIONS)[number];
export const TIP_DECISIONS = ['approve', 'remove', 'clear'] as const;
export const LANDMARK_DECISIONS = ['approve', 'reject'] as const;
// The moderation queue (docs/moderation.md in the app repo).
export const REPORT_KINDS = ['review', 'photo', 'place-photo', 'reply', 'reply-held', 'tip', 'landmark', 'profile', 'itinerary'] as const;
export const REPORT_DECISIONS = ['remove', 'dismiss', 'eject'] as const;
// A reply is "reviewId/replyId"; everything else is one Firestore id.
const REPORT_TARGET = /^[A-Za-z0-9_.-]{1,200}(\/[A-Za-z0-9_.-]{1,100})?$/;
const LANDMARK_ID = /^[A-Za-z0-9_.-]{1,200}$/;
const TIP_ID = /^[A-Za-z0-9_.-]{1,300}$/;
const GEN = /^[A-Za-z0-9-]{1,64}$/;
const tipIdOk = (v: string) => TIP_ID.test(v) && v !== '.' && v !== '..' && !/^__.*__$/.test(v);

// Only the fields each action takes pass through, checked here too.
export function jobParams(action: JobAction, input: unknown): Record<string, string | null> | null {
  if (action === 'delete-account-on-request') {
    // An email or uid, typed twice, and why. The app checks them again.
    const d = (input || {}) as Record<string, unknown>;
    const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
    if (!text(d.target, 254) || !text(d.confirm, 254) || !text(d.reason, 500)) return null;
    return { target: d.target as string, confirm: d.confirm as string, reason: d.reason as string };
  }
  if (action === 'landmark-moderate') {
    const y = (input || {}) as Record<string, unknown>;
    if (typeof y.landmarkId !== 'string' || !LANDMARK_ID.test(y.landmarkId) || y.landmarkId === '.' || y.landmarkId === '..') return null;
    if (!LANDMARK_DECISIONS.includes(y.decision as (typeof LANDMARK_DECISIONS)[number])) return null;
    return { landmarkId: y.landmarkId, decision: y.decision as string };
  }
  if (action === 'report-decide') {
    const z = (input || {}) as Record<string, unknown>;
    if (!REPORT_KINDS.includes(z.kind as (typeof REPORT_KINDS)[number])) return null;
    if (typeof z.targetId !== 'string' || !REPORT_TARGET.test(z.targetId) || z.targetId.split('/').some((p) => p === '.' || p === '..' || /^__.*__$/.test(p))) return null;
    const isReply = z.kind === 'reply' || z.kind === 'reply-held';
    if (isReply !== z.targetId.includes('/')) return null;
    if (!REPORT_DECISIONS.includes(z.decision as (typeof REPORT_DECISIONS)[number])) return null;
    return { kind: z.kind as string, targetId: z.targetId, decision: z.decision as string };
  }
  if (action !== 'tip-moderate') return {};
  const x = (input || {}) as Record<string, unknown>;
  if (typeof x.tipId !== 'string' || !tipIdOk(x.tipId)) return null;
  if (!TIP_DECISIONS.includes(x.decision as (typeof TIP_DECISIONS)[number])) return null;
  // The post the owner reviewed (its gen): a decision never lands on a newer one.
  if (x.gen !== null && (typeof x.gen !== 'string' || !GEN.test(x.gen))) return null;
  return { tipId: x.tipId, decision: x.decision as string, gen: x.gen as string | null };
}

export async function forwardJob(action: unknown, { appUrl = process.env.APP_URL, secret = process.env.ADMIN_JOBS_SECRET, fetchImpl = fetch, params = undefined as unknown } = {}): Promise<{ status: number; body: unknown }> {
  if (!JOB_ACTIONS.includes(action as JobAction)) return { status: 400, body: { error: 'Unknown action.' } };
  const extra = jobParams(action as JobAction, params);
  if (!extra) return { status: 400, body: { error: 'Bad request.' } };
  if (!appUrl || !secret) return { status: 503, body: { error: 'APP_URL and ADMIN_JOBS_SECRET must be set on the dashboard.' } };
  try {
    const r = await fetchImpl(`${appUrl.replace(/\/$/, '')}/api/admin-jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ action, ...extra }),
    });
    const text = await r.text().catch(() => '');
    // The app (or Vercel in front of it) refusing the server-to-server call
    // is not the dashboard session expiring: answer 502 so the page shows the
    // reason instead of treating a 401 as "signed out" and looping to /login.
    const status = r.status === 401 || r.status === 403 ? 502 : r.status;
    try {
      return { status, body: JSON.parse(text) };
    } catch {
      // Not the app's own JSON: usually Vercel (Deployment Protection) or a wrong address.
      const host = new URL(appUrl).host;
      const said = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
      const hint = r.status === 401 || r.status === 403 ? ' Vercel Deployment Protection may be blocking server requests, or APP_URL points at the wrong deployment.' : '';
      return { status, body: { error: `${host} answered ${r.status}${said ? ` (“${said}”)` : ' with no message'}.${hint}` } };
    }
  } catch (e) {
    return { status: 502, body: { error: `Could not reach the app: ${String((e as Error)?.message || e)}` } };
  }
}
