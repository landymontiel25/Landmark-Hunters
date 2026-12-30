// @vitest-environment jsdom
// The Test tab's Mapr provider card (owner, 2026-12-29): shows the
// provider and model, Spark's last error (or that there is none), and runs
// the live Spark check with its result and latency. The server is faked.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ health: null, live: null, calls: [] }));
vi.mock('../lib/maprHealth', () => ({
  fetchMaprHealth: async () => (h.calls.push('get'), h.health),
  runLiveSparkTest: async () => (h.calls.push('live'), typeof h.live === 'function' ? h.live() : h.live),
}));

const { default: MaprHealthCard } = await import('./MaprHealthCard.jsx');

const SPARK = { provider: 'spark', models: ['muse-spark-1.3'], rawProviderSet: true, keyPresent: true, lastSparkError: null, lastSparkSuccessAt: null, diagnosticsRead: true };
let container;
let root;
const render = async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MaprHealthCard />));
  return container;
};
const button = (name) => [...container.querySelectorAll('button')].find((b) => b.textContent === name);

beforeEach(() => {
  h.health = { ok: true, status: 200, body: SPARK };
  h.live = null;
  h.calls = [];
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('MaprHealthCard', () => {
  it('shows the provider, model, switch and key, and that no Spark error is recorded', async () => {
    const el = await render();
    expect(el.querySelector('[data-testid="mhc-provider"]').textContent).toBe('Muse Spark');
    expect(el.querySelector('[data-testid="mhc-model"]').textContent).toBe('muse-spark-1.3');
    expect(el.textContent).toContain('No Spark errors recorded');
    expect(el.textContent).toContain('None recorded');
    expect(el.textContent).not.toMatch(/—/);
  });

  it('shows the last Spark error status, message and time', async () => {
    h.health = { ok: true, status: 200, body: { ...SPARK, provider: 'claude', models: ['claude-haiku-4-5', 'claude-sonnet-5'], lastSparkError: { status: 401, message: 'invalid key [redacted]', at: '2026-12-29T10:00:00.000Z', model: 'muse-spark-1.3' } } };
    const el = await render();
    expect(el.querySelector('[data-testid="mhc-provider"]').textContent).toBe('Claude');
    expect(el.querySelector('[data-testid="mhc-model"]').textContent).toBe('claude-haiku-4-5 or claude-sonnet-5, chosen per message');
    const block = el.querySelector('[data-testid="mhc-last-error"]');
    expect(block.textContent).toContain('Status 401');
    expect(block.textContent).toContain('invalid key [redacted]');
    expect(block.textContent).toContain(new Date('2026-12-29T10:00:00.000Z').toLocaleString());
  });

  it('runs the live Spark test once per tap, showing the answer and latency', async () => {
    let finish;
    h.live = () => new Promise((r) => (finish = r));
    await render();
    await act(async () => button('Run live Spark test').click());
    const running = button('Testing Spark...');
    expect(running.disabled).toBe(true);
    expect(running.getAttribute('aria-busy')).toBe('true');
    await act(async () => finish({ ok: true, status: 200, body: { ok: true, status: 200, latencyMs: 812, model: 'muse-spark-1.3', text: 'OK' } }));
    expect(container.querySelector('[data-testid="mhc-live-result"]').textContent).toBe('Spark answered in 812 ms: OK');
    expect(h.calls).toEqual(['get', 'live']);
  });

  it('shows a failed live test, and a refused one', async () => {
    h.live = { ok: true, status: 200, body: { ok: false, status: 401, latencyMs: 90, model: 'muse-spark-1.3', error: 'invalid key [redacted]' } };
    await render();
    await act(async () => button('Run live Spark test').click());
    const result = container.querySelector('[data-testid="mhc-live-result"]');
    expect(result.getAttribute('role')).toBe('alert');
    expect(result.textContent).toBe('Spark failed (401) after 90 ms: invalid key [redacted]');
    h.live = { ok: false, status: 429, body: { error: 'Too many tries. Wait a bit, then try again.' } };
    await act(async () => button('Run live Spark test').click());
    expect(container.querySelector('[data-testid="mhc-live-result"]').textContent).toBe('Too many tries. Wait a bit, then try again.');
  });

  it('says when the provider could not load, with Try again', async () => {
    h.health = { ok: false, status: 403, body: { error: 'Not allowed.' } };
    const el = await render();
    expect(el.querySelector('[role="alert"]').textContent).toBe('Not allowed.');
    h.health = { ok: true, status: 200, body: SPARK };
    await act(async () => button('Try again').click());
    expect(el.querySelector('[data-testid="mhc-provider"]').textContent).toBe('Muse Spark');
  });
});
