// @vitest-environment jsdom
//
// How the app shows a Mapr reply (owner, 2026-12-29): several options as a
// real list, a comparison with a heading per thing, every place name the
// link itself (Google Maps and the Landmark Hunters map), and a plain reply
// exactly as before. The run proof renders the server's own output for the
// owner's ski sample and a comparison (api/plan-ai.format.test.js proves the
// server sends exactly these).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import MaprReplyText from '../components/MaprReplyText';
import { COMPARE_SERVER_REPLY, COMPARE_STOPS, SKI_SERVER_REPLY, SKI_STOPS } from '../../api/_lib/maprFormat.fixtures.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// A web place's spot is looked up when its sheet opens: no match unless a
// test sets one.
const spot = vi.hoisted(() => ({ next: null, queries: [] }));
vi.mock('../lib/placeLookup', () => ({
  lookupPlace: async (q) => {
    spot.queries.push(q);
    if (!spot.next) throw new Error('No match');
    return spot.next;
  },
}));

let container;
let root;
afterEach(() => {
  spot.next = null;
  spot.queries.length = 0;
  act(() => root?.unmount());
  container?.remove();
  document.body.innerHTML = '';
  container = null;
  root = null;
});

function MapStub() {
  const loc = useLocation();
  return <div data-testid="map-tab">{JSON.stringify(loc.state)}</div>;
}
async function show(text, stops = []) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/mapr']}>
        <Routes>
          <Route path="/mapr" element={<div className="chatlab-bubble"><MaprReplyText text={text} stops={stops} /></div>} />
          <Route path="/" element={<MapStub />} />
        </Routes>
      </MemoryRouter>
    )
  );
  return container;
}
const click = async (el) => act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const sheetButton = (label) => [...document.querySelectorAll('.mapr-place-sheet button, .mapr-place-sheet a')].find((b) => b.textContent.includes(label));

describe('MaprReplyText', () => {
  it('a plain reply is the one paragraph it always was', async () => {
    const el = await show('Try Autana tonight.');
    expect(el.querySelectorAll('p')).toHaveLength(1);
    expect(el.querySelector('p').textContent).toBe('Try Autana tonight.');
    expect(el.querySelector('ol, ul, h4')).toBeNull();
  });

  it('a lone "- thing" or a text with an odd hyphen stays plain text', async () => {
    const el = await show('- just one\nand a second line');
    expect(el.querySelector('ol, ul')).toBeNull();
    expect(el.textContent).toContain('- just one');
  });

  it('numbered lines are a real ordered list, bullets an unordered one, ## a heading', async () => {
    const el = await show('Two ideas:\n1. First\n2. Second\n## Also\n- One\n- Two');
    expect([...el.querySelectorAll('ol > li')].map((li) => li.textContent)).toEqual(['First', 'Second']);
    expect([...el.querySelectorAll('ul > li')].map((li) => li.textContent)).toEqual(['One', 'Two']);
    expect(el.querySelector('h4.mapr-reply-h').textContent).toBe('Also');
    expect(el.querySelector('.mapr-reply > p').textContent).toBe('Two ideas:');
  });

  it('run proof, the ski sample: a numbered list whose place names are the links', async () => {
    const el = await show(SKI_SERVER_REPLY, SKI_STOPS);
    const [lead, last] = [...el.querySelectorAll('.mapr-reply > p')];
    expect(lead.textContent).toBe("You're right by Canyons Village at Park City Mountain, so start there:");
    const items = [...el.querySelectorAll('ol.mapr-reply-list > li')];
    expect(items.map((li) => li.textContent)).toEqual([
      '\u{1F7E2} Mellow Moose, off High Meadow Express, easy green for beginners',
      '\u{1F7E2} High Meadow Park, dedicated learning area',
    ]);
    expect([...items[0].querySelectorAll('.chat-place-link')].map((b) => b.textContent)).toEqual(['Mellow Moose', 'High Meadow Express']);
    // High Meadow Park has no card: its name is a link too ({{placeq:...}}).
    expect([...items[1].querySelectorAll('.chat-place-link')].map((b) => b.textContent)).toEqual(['High Meadow Park']);
    expect(el.textContent).not.toMatch(/\{\{|\}\}/);
    expect(lead.querySelector('.chat-place-link').textContent).toBe('Canyons Village at Park City Mountain');
    expect(last.textContent).toBe('Your location to Canyons Village at Park City Mountain: 1.1 mi, about 4 min driving with current traffic.');
    expect(last.querySelector('.chat-place-link').textContent).toBe('Canyons Village at Park City Mountain');
    // Nothing added under a name: no link lines, no URLs in the text.
    expect(el.textContent).not.toMatch(/https?:|Google Maps|map\)/);
    expect(el.querySelector('.mapr-reply').innerHTML).toMatchSnapshot();
  });

  it('run proof, the comparison: a heading per place with matching bullets, the extras last', async () => {
    const el = await show(COMPARE_SERVER_REPLY, COMPARE_STOPS);
    const heads = [...el.querySelectorAll('h4.mapr-reply-h')];
    expect(heads.map((h) => h.textContent)).toEqual(['Elbow Reef Lighthouse', 'Wyannie Malone Historical Museum', 'Good to know']);
    expect(heads[0].querySelector('.chat-place-link')).not.toBeNull();
    expect(heads[1].querySelector('.chat-place-link')).not.toBeNull();
    const lists = [...el.querySelectorAll('ul.mapr-reply-list')].map((ul) => [...ul.children].map((li) => li.textContent));
    expect(lists).toEqual([['What it is: a lighthouse', 'Inside: stairs to the top'], ['What it is: a history museum', 'Inside: local history exhibits'], ['Both are in Hope Town.']]);
    expect(el.querySelector('.mapr-reply').innerHTML).toMatchSnapshot();
  });

  it('tapping a name offers Google Maps and the Landmark Hunters map, in place, not on a line below', async () => {
    const el = await show(SKI_SERVER_REPLY, SKI_STOPS);
    const link = el.querySelector('ol .chat-place-link');
    expect(link.tagName).toBe('BUTTON');
    expect(link.getAttribute('aria-haspopup')).toBe('dialog');
    await click(link);
    const google = sheetButton('Open in Google Maps');
    expect(google.getAttribute('href')).toBe('https://www.google.com/maps/search/?api=1&query=40.677952%2C-111.578483');
    expect(google.getAttribute('target')).toBe('_blank');
    expect(sheetButton('Open its page').getAttribute('href')).toBe('/landmarks/park-city/mellow-moose-canyons');
    await click(sheetButton('Show on Landmark Hunters map'));
    expect(JSON.parse(document.querySelector('[data-testid="map-tab"]').textContent)).toEqual({
      focusPlace: { lat: 40.677952, lng: -111.578483, name: 'Mellow Moose', id: 'mellow-moose-canyons', region: 'park-city' },
    });
  });

  it('a place found on the web links Google Maps by name and its source page', async () => {
    const stops = [{ external: true, name: 'Sunset Pizza', place: 'Treasure Cay', url: 'https://example.com/sunset-pizza' }];
    const el = await show('Two spots:\n1. {{place:1}}, wood fired\n2. Something else, too', stops);
    await click(el.querySelector('.chat-place-link'));
    expect(new URL(sheetButton('Open in Google Maps').getAttribute('href')).searchParams.get('query')).toBe('Sunset Pizza, Treasure Cay');
    expect(sheetButton('Open where I found it').getAttribute('href')).toBe('https://example.com/sunset-pizza');
    expect(document.querySelector('.mapr-place-sheet').textContent).toContain("I couldn't pin this spot on our map. Google Maps will still find it.");
  });

  it("a place with no card is looked up on tap and shows on the Landmark Hunters map (PR #1139 review)", async () => {
    spot.next = { lat: 40.6779, lng: -111.5801, address: 'Canyons Village', placeId: 'ChIJhmp' };
    const el = await show(SKI_SERVER_REPLY, SKI_STOPS);
    await click(el.querySelectorAll('ol > li')[1].querySelector('.chat-place-link'));
    expect(spot.queries).toEqual(['High Meadow Park, Canyons Village, Park City']);
    // Google Maps opens the exact place the lookup found.
    expect(sheetButton('Open in Google Maps').getAttribute('href')).toBe('https://www.google.com/maps/search/?api=1&query=High+Meadow+Park&query_place_id=ChIJhmp');
    await click(sheetButton('Show on Landmark Hunters map'));
    expect(JSON.parse(document.querySelector('[data-testid="map-tab"]').textContent)).toEqual({
      focusPlace: { lat: 40.6779, lng: -111.5801, name: 'High Meadow Park', id: null, region: null },
    });
  });

  it("a place with no card that can't be found says so in the first person and still offers Google Maps", async () => {
    const el = await show(SKI_SERVER_REPLY, SKI_STOPS);
    await click(el.querySelectorAll('ol > li')[1].querySelector('.chat-place-link'));
    expect(new URL(sheetButton('Open in Google Maps').getAttribute('href')).searchParams.get('query')).toBe('High Meadow Park, Canyons Village, Park City');
    expect(sheetButton('Show on Landmark Hunters map')).toBeUndefined();
    expect(document.querySelector('.mapr-place-sheet').textContent).toContain("I couldn't pin this spot on our map. Google Maps will still find it.");
  });

  it('a place with no card that is a catalog place also shows on the Landmark Hunters map', async () => {
    const el = await show('Walk on to {{placeq:Hope Town Harbour|Hope Town|abacos/hope-town-harbour}}.', []);
    const link = el.querySelector('.chat-place-link');
    expect(link.textContent).toBe('Hope Town Harbour');
    await click(link);
    expect(sheetButton('Open its page').getAttribute('href')).toBe('/landmarks/abacos/hope-town-harbour');
    await click(sheetButton('Show on Landmark Hunters map'));
    expect(JSON.parse(document.querySelector('[data-testid="map-tab"]').textContent).focusPlace).toMatchObject({ name: 'Hope Town Harbour', id: 'hope-town-harbour', region: 'abacos' });
  });
});
