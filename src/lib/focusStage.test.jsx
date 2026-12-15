// @vitest-environment jsdom
// Stage the focus (principle 6): every overlay opens the stage and closes
// it; nested overlays keep it on until the last one goes, in any order,
// and it never counts below zero. The DOM watcher picks up dialogs, glass
// sheets and celebrations by themselves; the account menu and the coach
// marks wire in directly.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import { installFocusStage, openStage, resetFocusStage, spotlightCenter, stageCount, useFocusStage } from './focusStage';
import ConfirmSheet from '../components/ConfirmSheet';
import CheckInBlast from '../components/CheckInBlast';
import GlassSheet from '../components/GlassSheet';
import { TabCoachRing, PlusCoachRing } from '../components/itineraryCoach/CoachVisuals';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const on = () => document.body.classList.contains('stage-on');
const has = (c) => document.body.classList.contains(c);
// MutationObserver callbacks run as microtasks.
const flush = () => act(async () => {});

function reducedMotion(value) {
  vi.stubGlobal('matchMedia', (q) => ({ matches: value && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}

let container;
let root;
beforeEach(() => {
  resetFocusStage();
  reducedMotion(false);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  resetFocusStage();
  vi.unstubAllGlobals();
});

describe('focusStage: ref counting', () => {
  it('turns on with the first overlay and off only after the last', () => {
    expect(on()).toBe(false);
    const a = openStage();
    expect(on()).toBe(true);
    const b = openStage();
    expect(stageCount()).toBe(2);
    a();
    expect(on()).toBe(true);
    b();
    expect(stageCount()).toBe(0);
    expect(on()).toBe(false);
  });

  it('closes in any order, nested three deep', () => {
    const a = openStage();
    const b = openStage();
    const c = openStage();
    b();
    a();
    expect(on()).toBe(true);
    c();
    expect(on()).toBe(false);
  });

  it('a release called twice counts once and never goes below zero', () => {
    const a = openStage();
    const b = openStage();
    a();
    a();
    a();
    expect(stageCount()).toBe(1);
    expect(on()).toBe(true);
    b();
    b();
    expect(stageCount()).toBe(0);
    expect(on()).toBe(false);
    expect(has('stage-keep-main')).toBe(false);
    expect(has('stage-still')).toBe(false);
  });

  it('an overlay inside .app-main keeps the page from scaling (it would scale too)', () => {
    const main = document.createElement('main');
    main.className = 'app-main';
    const inner = document.createElement('div');
    main.appendChild(inner);
    document.body.appendChild(main);
    const outside = openStage(document.createElement('div'));
    expect(has('stage-keep-main')).toBe(false);
    const inside = openStage(inner);
    expect(has('stage-keep-main')).toBe(true);
    inside();
    expect(has('stage-keep-main')).toBe(false);
    outside();
  });

  it('scales about the middle of the screen, measured once when it turns on', () => {
    const main = document.createElement('main');
    main.className = 'app-main';
    main.getBoundingClientRect = () => ({ top: -600, left: 0, width: 390, height: 3000 });
    document.body.appendChild(main);
    vi.stubGlobal('innerHeight', 800);
    const a = openStage();
    expect(document.body.style.getPropertyValue('--stage-origin-y')).toBe('1000px');
    main.getBoundingClientRect = () => {
      throw new Error('measured again');
    };
    const b = openStage();
    b();
    a();
  });

  it('reduced motion: stage-still, so the page dims but never scales', () => {
    reducedMotion(true);
    const a = openStage();
    expect(on()).toBe(true);
    expect(has('stage-still')).toBe(true);
    a();
    expect(has('stage-still')).toBe(false);
  });

  it('without reduced motion there is no stage-still', () => {
    const a = openStage();
    expect(has('stage-still')).toBe(false);
    a();
  });
});

describe('focusStage: useFocusStage', () => {
  function Menu({ open }) {
    const ref = useRef(null);
    useFocusStage(open, ref);
    return <div ref={ref} />;
  }
  it('holds the stage while active and mounted', () => {
    act(() => root.render(<Menu open={false} />));
    expect(on()).toBe(false);
    act(() => root.render(<Menu open />));
    expect(on()).toBe(true);
    act(() => root.render(<Menu open={false} />));
    expect(on()).toBe(false);
    act(() => root.render(<Menu open />));
    act(() => root.render(<span />));
    expect(stageCount()).toBe(0);
    expect(on()).toBe(false);
  });
});

describe('focusStage: the DOM watcher', () => {
  let uninstall;
  beforeEach(() => {
    uninstall = installFocusStage();
  });
  afterEach(() => uninstall());

  it('a .modal-backdrop dialog turns it on, and off when it leaves', async () => {
    const b = document.createElement('div');
    b.className = 'modal-backdrop';
    document.body.appendChild(b);
    await flush();
    expect(on()).toBe(true);
    b.remove();
    await flush();
    expect(on()).toBe(false);
  });

  it('a glass sheet hands the stage back the moment it starts sliding away', async () => {
    const b = document.createElement('div');
    b.className = 'modal-backdrop glass-backdrop';
    document.body.appendChild(b);
    await flush();
    expect(on()).toBe(true);
    b.setAttribute('data-closing', '');
    await flush();
    expect(on()).toBe(false);
    b.remove();
    await flush();
    expect(stageCount()).toBe(0);
  });

  it('the check-in blast and the mission celebration count too', async () => {
    const blast = document.createElement('div');
    blast.className = 'checkin-blast';
    const mc = document.createElement('div');
    mc.className = 'mc-overlay';
    document.body.append(blast, mc);
    await flush();
    expect(stageCount()).toBe(2);
    blast.remove();
    await flush();
    expect(on()).toBe(true);
    mc.remove();
    await flush();
    expect(on()).toBe(false);
  });

  it('a dialog over a sheet: nested, closed in either order', async () => {
    const sheet = document.createElement('div');
    sheet.className = 'modal-backdrop';
    const dialog = document.createElement('div');
    dialog.className = 'modal-backdrop';
    document.body.append(sheet);
    await flush();
    document.body.append(dialog);
    await flush();
    expect(stageCount()).toBe(2);
    sheet.remove();
    await flush();
    expect(on()).toBe(true);
    dialog.remove();
    await flush();
    expect(on()).toBe(false);
  });

  it('a real ConfirmSheet registers on mount and unregisters on unmount', async () => {
    await act(async () => root.render(<ConfirmSheet title="Delete?" onConfirm={() => {}} onCancel={() => {}} />));
    await flush();
    expect(on()).toBe(true);
    await act(async () => root.render(<span />));
    await flush();
    expect(on()).toBe(false);
  });

  it('a real GlassSheet registers on mount and hands the stage back as it starts to slide away', async () => {
    let close;
    await act(async () =>
      root.render(
        <GlassSheet onClose={() => {}}>
          {(dismiss) => {
            close = dismiss;
            return <p>Saved</p>;
          }}
        </GlassSheet>
      )
    );
    await flush();
    expect(on()).toBe(true);
    await act(async () => close());
    await flush();
    expect(document.querySelector('.glass-backdrop').hasAttribute('data-closing')).toBe(true);
    expect(on()).toBe(false);
    await act(async () => root.render(<span />));
    await flush();
    expect(stageCount()).toBe(0);
  });

  it('a real CheckInBlast registers on mount and unregisters on unmount', async () => {
    await act(async () => root.render(<CheckInBlast landmarkName="Liberty Bell" onDone={() => {}} />));
    await flush();
    expect(on()).toBe(true);
    await act(async () => root.render(<span />));
    await flush();
    expect(on()).toBe(false);
  });

  it('uninstalling lets go of everything it held', async () => {
    const b = document.createElement('div');
    b.className = 'modal-backdrop';
    document.body.appendChild(b);
    await flush();
    expect(on()).toBe(true);
    uninstall();
    expect(on()).toBe(false);
    uninstall = () => {};
  });
});

describe('Coach mark spotlight', () => {
  it('centres its clear circle on the ring, in whole pixels', () => {
    expect(spotlightCenter({ left: 10.4, top: 700, width: 41, height: 30 })).toEqual({ x: 31, y: 715 });
    expect(spotlightCenter({ left: 0, top: 0, width: 0, height: 0 })).toBeNull();
    expect(spotlightCenter(null)).toBeNull();
  });

  it('the live rings put a dim on <body> around them; a preview ring does not', async () => {
    await act(async () => root.render(<TabCoachRing spotlight />));
    const spot = document.body.querySelector(':scope > .coach-spotlight');
    expect(spot).toBeTruthy();
    expect(spot.getAttribute('aria-hidden')).toBe('true');
    await act(async () => root.render(<PlusCoachRing />));
    expect(document.querySelector('.coach-spotlight')).toBeNull();
  });

  it('follows the ring: the circle sits on its middle', async () => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 200, top: 780, width: 40, height: 28 });
    await act(async () => root.render(<PlusCoachRing spotlight />));
    const spot = document.querySelector('.coach-spotlight');
    expect(spot.hidden).toBe(false);
    expect(spot.style.getPropertyValue('--spot-x')).toBe('220px');
    expect(spot.style.getPropertyValue('--spot-y')).toBe('794px');
    rect.mockRestore();
  });

  it('is not a stage overlay: it does not recede the page, and goes when the ring goes', async () => {
    function Host() {
      const [shown, setShown] = useState(true);
      return (
        <>
          {shown && <TabCoachRing spotlight />}
          <button type="button" onClick={() => setShown(false)}>
            hide
          </button>
        </>
      );
    }
    await act(async () => root.render(<Host />));
    expect(document.querySelector('.coach-spotlight')).toBeTruthy();
    expect(on()).toBe(false);
    await act(async () => container.querySelector('button').click());
    expect(document.querySelector('.coach-spotlight')).toBeNull();
  });

  it('a ring drawn inside the tutorial phone gets no page-wide dim', async () => {
    await act(async () =>
      root.render(
        <div className="tut-screen">
          <TabCoachRing spotlight />
        </div>
      )
    );
    expect(document.querySelector('.coach-spotlight').hidden).toBe(true);
  });
});
