// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { siAppstore, siFacebook, siGoogle, siInstagram, siTiktok, siYoutube } from 'simple-icons';
import { HEARD_FROM } from '../lib/heardFromOptions';
import HeardFromQuestion from './HeardFromQuestion.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => container?.remove());

async function render() {
  const onAnswer = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(<HeardFromQuestion onAnswer={onAnswer} onSkip={() => {}} />));
  return { el: container, onAnswer };
}

const pills = (el) => [...el.querySelectorAll('.heard-from-option')];

// Brand logos from simple-icons (CC0), drawn inline: id -> the package icon.
const BRANDS = {
  instagram: siInstagram,
  tiktok: siTiktok,
  facebook: siFacebook,
  youtube: siYoutube,
  google: siGoogle,
  'app-store': siAppstore,
};
const EMOJI = {
  tv: '\u{1F4FA}',
  airline: '\u{2708}\u{FE0F}',
  airport: '\u{1F6EB}',
  hotel: '\u{1F3E8}',
  'tour-guide': '\u{1F9ED}',
  'friend-family': '\u{1F465}',
  other: '\u{1F4AC}',
};

describe('"How did you hear about Landmark Hunters?" icons', () => {
  it('keeps the answers, their order and their ids unchanged', async () => {
    expect(HEARD_FROM.map((o) => o.id)).toEqual(['tv', 'airline', 'airport', 'hotel', 'instagram', 'tiktok', 'facebook', 'youtube', 'tour-guide', 'friend-family', 'google', 'app-store', 'other']);
    const { el, onAnswer } = await render();
    expect(pills(el).map((b) => b.querySelector('.heard-from-label').textContent)).toEqual(HEARD_FROM.map((o) => o.label));
    // A tap still reports the same stored value.
    await act(async () => pills(el)[4].click());
    expect(onAnswer).toHaveBeenCalledWith('instagram');
  });

  it('puts one icon to the left of every label: a brand SVG for the six brands, an emoji for the rest', async () => {
    const { el } = await render();
    pills(el).forEach((b, i) => {
      const { id } = HEARD_FROM[i];
      const icon = b.firstElementChild;
      expect(icon.classList.contains('heard-from-icon'), id).toBe(true);
      expect(icon.nextElementSibling.classList.contains('heard-from-label'), id).toBe(true);
      expect(b.querySelectorAll('.heard-from-icon'), id).toHaveLength(1);
      // Decorative: the label alone is the button's accessible name.
      expect(icon.getAttribute('aria-hidden'), id).toBe('true');
      const svg = icon.querySelector('svg');
      if (BRANDS[id]) {
        expect(svg, id).toBeTruthy();
        expect(svg.getAttribute('data-brand')).toBe(id);
        expect(svg.querySelector('path').getAttribute('d')).toBe(BRANDS[id].path);
        expect(icon.textContent, id).toBe('');
      } else {
        expect(svg, id).toBeNull();
        expect(icon.textContent, id).toBe(EMOJI[id]);
      }
    });
    expect(el.querySelectorAll('.heard-from-icon svg')).toHaveLength(6);
  });

  it('draws brands in their color, and TikTok (black) in the text color so it shows in dark mode', async () => {
    const { el } = await render();
    const fill = (id) => el.querySelector(`svg[data-brand="${id}"] path`).getAttribute('fill');
    expect(fill('instagram')).toBe(`#${siInstagram.hex}`);
    expect(fill('facebook')).toBe(`#${siFacebook.hex}`);
    expect(fill('youtube')).toBe(`#${siYoutube.hex}`);
    expect(fill('google')).toBe(`#${siGoogle.hex}`);
    expect(fill('app-store')).toBe(`#${siAppstore.hex}`);
    expect(fill('tiktok')).toBe('currentColor');
  });

  it('never hotlinks: no image URLs in the icons', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('.heard-from-option img, .heard-from-option image, .heard-from-option use')).toHaveLength(0);
  });
});

// Onboarding's Go Back from the next screen (2026-12-14): the answer given
// shows again, Other's box open with its words.
describe('HeardFromQuestion: the answer given before', () => {
  const show = async (initialAnswer) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<HeardFromQuestion onAnswer={() => {}} onSkip={() => {}} initialAnswer={initialAnswer} />));
    return container;
  };
  it('marks a one-tap answer picked', async () => {
    const el = await show({ id: 'instagram', other: '' });
    expect(pills(el).filter((p) => p.getAttribute('aria-pressed') === 'true').map((p) => p.textContent)).toEqual(['Instagram']);
  });
  it('opens Other with its words', async () => {
    const el = await show({ id: 'other', other: 'A podcast' });
    expect(el.querySelector('.heard-from-other-input').value).toBe('A podcast');
  });
});
