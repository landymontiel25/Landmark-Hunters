// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import Lightbox from './Lightbox';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.scrollTo = () => {};
let root;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const pointer = (type, el, x = 100, y = 100, id = 1) => {
  const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerId', { value: id });
  el.dispatchEvent(e);
};
async function open(onClose = vi.fn()) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" alt="A place" onClose={onClose} />));
  return { onClose, stage: document.querySelector('.lightbox-stage'), img: () => document.querySelector('.lightbox-stage img') };
}

describe('Lightbox', () => {
  it('opens full-screen with a Close button', async () => {
    const { onClose } = await open();
    const close = document.querySelector('.lightbox-close');
    expect(close.getAttribute('aria-label')).toBe('Close');
    await act(async () => close.click());
    expect(onClose).toHaveBeenCalled();
  });

  it('double-tap zooms in and back out', async () => {
    const { img } = await open();
    const tap = async () => {
      await act(async () => pointer('pointerdown', img()));
      await act(async () => pointer('pointerup', img()));
    };
    await tap();
    await tap();
    expect(img().style.transform).toContain('scale(2.5)');
    await tap();
    await tap();
    expect(img().style.transform).toContain('scale(1)');
  });

  it('pinches to zoom, never past the limit once settled', async () => {
    const { img } = await open();
    await act(async () => pointer('pointerdown', img(), 100, 100, 1));
    await act(async () => pointer('pointerdown', img(), 200, 100, 2));
    await act(async () => pointer('pointermove', img(), 400, 100, 2));
    expect(Number(/scale\(([\d.]+)\)/.exec(img().style.transform)[1])).toBeGreaterThan(2);
    await act(async () => pointer('pointerup', img(), 400, 100, 2));
    await act(async () => pointer('pointerup', img(), 100, 100, 1));
    expect(Number(/scale\(([\d.]+)\)/.exec(img().style.transform)[1])).toBeLessThanOrEqual(5);
  });

  it('a tap beside the photo closes it', async () => {
    const { onClose, stage } = await open();
    await act(async () => stage.click());
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a Wikimedia Commons photo's credit line", async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const commonsCredit = { author: 'Ann Lee', license: 'CC BY-SA 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
    await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" commonsCredit={commonsCredit} onClose={() => {}} />));
    const line = document.querySelector('.lightbox-credit');
    expect(line.textContent).toBe('Photo: Ann Lee, CC BY-SA 4.0');
    expect(line.querySelector('a').getAttribute('href')).toBe(commonsCredit.pageUrl);
  });

  it("shows only the Google credit when given both it and a Commons one", async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const credit = { attributions: [{ name: 'Joe Smith', uri: 'https://maps.google.com/joe' }] };
    const commonsCredit = { author: 'Ann Lee', license: 'CC BY-SA 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
    await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" credit={credit} commonsCredit={commonsCredit} onClose={() => {}} />));
    const lines = document.querySelectorAll('.lightbox-credit');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toContain('Joe Smith');
    expect(lines[0].textContent).toContain('via Google Maps');
    expect(document.body.textContent).not.toContain('Ann Lee');
  });
});
