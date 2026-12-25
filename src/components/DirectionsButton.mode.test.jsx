// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
const { default: DirectionsButton } = await import('./DirectionsButton.jsx');

const pills = () => [...document.querySelectorAll('.directions-sheet .itin-mode-pill')].map((b) => b.textContent);
const link = (re) => [...document.querySelectorAll('.directions-sheet a')].find((a) => re.test(a.textContent))?.getAttribute('href');

async function open(props) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => root.render(<DirectionsButton {...props} />));
  await act(async () => el.querySelector('button').click());
  return root;
}

afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('Get directions asks how you are getting around (owner, 2026-11-23)', () => {
  it('offers Drive, Walk, Bus, Bike in that order; the pick goes to the links and the map (owner, 2026-12-24)', async () => {
    localStorage.setItem('lh-last-fix', JSON.stringify({ lat: 25.77, lng: -80.19, t: Date.now() }));
    await open({ name: 'Brickell City Centre', lat: 25.7672, lng: -80.1931, place: { id: 'brickell-city-centre', region: 'miami' } });
    expect(pills()).toEqual(['Drive', 'Walk', 'Bus', 'Bike']);
    expect(link(/Google/)).toContain('travelmode=walking');
    expect(link(/Apple/)).toContain('dirflg=w');
    const drive = [...document.querySelectorAll('.itin-mode-pill')].find((b) => b.textContent === 'Drive');
    await act(async () => drive.click());
    expect(link(/Google/)).toContain('travelmode=driving');
    expect(link(/Apple/)).toContain('dirflg=d');
    const map = [...document.querySelectorAll('.directions-sheet button')].find((b) => /Open in Map/.test(b.textContent));
    await act(async () => map.click());
    expect(navigate).toHaveBeenCalledWith('/', { state: { directionsTo: expect.objectContaining({ mode: 'car' }) } });
  });

  it('Walk on a far place: still offered, walking links and a walking route on the Map', async () => {
    localStorage.setItem('lh-last-fix', JSON.stringify({ lat: 25.7617, lng: -80.1918, t: Date.now() }));
    await open({ name: 'Key West', lat: 24.5551, lng: -81.78, place: { id: 'key-west', region: 'miami' } });
    expect(pills()).toEqual(['Drive', 'Walk', 'Bus', 'Bike']);
    const walk = [...document.querySelectorAll('.itin-mode-pill')].find((b) => b.textContent === 'Walk');
    await act(async () => walk.click());
    expect(link(/Google/)).toContain('travelmode=walking');
    expect(link(/Apple/)).toContain('dirflg=w');
    const map = [...document.querySelectorAll('.directions-sheet button')].find((b) => /Open in Map/.test(b.textContent));
    await act(async () => map.click());
    expect(navigate).toHaveBeenCalledWith('/', { state: { directionsTo: expect.objectContaining({ mode: 'walk' }) } });
  });

  it('an island place (the Abacos): the same four, no Boat; a Boat start falls back to the suggestion', async () => {
    localStorage.setItem('lh-last-fix', JSON.stringify({ lat: 26.5462522, lng: -77.046387, t: Date.now() }));
    await open({ name: 'Tahiti Beach', lat: 26.5009193, lng: -76.9865984, place: { id: 'tahiti-beach', region: 'abacos' }, mode: 'boat' });
    expect(pills()).toEqual(['Drive', 'Walk', 'Bus', 'Bike']);
    expect(document.querySelector('.directions-sheet .itin-mode-pill[aria-checked="true"]').textContent).toBe('Drive');
    expect(link(/Google/)).toContain('travelmode=driving');
  });
});
