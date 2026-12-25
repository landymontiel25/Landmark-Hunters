// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { clearQuizResume, peekQuizResume, pruneQuizResume, quizAskText, QUIZ_RESUME_MAX_AGE_MS, saveQuizResume } from './quizResume';

const MATCH = { kind: 'city', path: '/trivia/miami', key: 'k1' };
const CITY = { kind: 'city', path: '/trivia/miami', key: 'k1' };

beforeEach(() => sessionStorage.clear());

describe('quizResume (Ask Mapr from a quiz, owner 2026-12-25)', () => {
  it('keeps one snapshot; peeking only reads, clearing removes it', () => {
    saveQuizResume({ ...CITY, index: 3 }, 1000);
    expect(peekQuizResume(MATCH, 2000)).toMatchObject({ index: 3, savedAt: 1000 });
    expect(peekQuizResume(MATCH, 2000)).toMatchObject({ index: 3 });
    clearQuizResume();
    expect(peekQuizResume(MATCH, 2000)).toBeNull();
  });

  it('only restores on the same history entry: same path with another key does not', () => {
    saveQuizResume({ ...CITY, index: 3 }, 0);
    expect(peekQuizResume({ ...MATCH, key: 'k2' }, 0)).toBeNull();
    expect(peekQuizResume({ ...MATCH, key: undefined }, 0)).toBeNull();
    // Left alone for its own entry.
    expect(peekQuizResume(MATCH, 0)).not.toBeNull();
    // A snapshot saved with no key never restores.
    saveQuizResume({ kind: 'city', path: '/trivia/miami' }, 0);
    expect(peekQuizResume({ ...MATCH, key: undefined }, 0)).toBeNull();
  });

  it('a new one replaces the last', () => {
    saveQuizResume({ ...CITY, index: 1 }, 1000);
    saveQuizResume({ ...CITY, index: 2 }, 1000);
    expect(peekQuizResume(MATCH, 1000).index).toBe(2);
  });

  it('lasts 30 minutes, then prune drops it (peek never writes)', () => {
    expect(QUIZ_RESUME_MAX_AGE_MS).toBe(30 * 60 * 1000);
    saveQuizResume(CITY, 0);
    expect(peekQuizResume(MATCH, QUIZ_RESUME_MAX_AGE_MS)).not.toBeNull();
    pruneQuizResume(QUIZ_RESUME_MAX_AGE_MS);
    expect(sessionStorage.length).toBe(1);
    expect(peekQuizResume(MATCH, QUIZ_RESUME_MAX_AGE_MS + 1)).toBeNull();
    expect(sessionStorage.length).toBe(1);
    pruneQuizResume(QUIZ_RESUME_MAX_AGE_MS + 1);
    expect(sessionStorage.length).toBe(0);
  });

  it('only matches its own kind and path, and leaves others alone', () => {
    saveQuizResume({ kind: 'landmark', path: '/landmarks', key: 'k1' }, 0);
    expect(peekQuizResume(MATCH, 0)).toBeNull();
    expect(peekQuizResume({ kind: 'landmark', path: '/landmarks?x=1', key: 'k1' }, 0)).toBeNull();
    expect(peekQuizResume({ kind: 'landmark', path: '/landmarks', key: 'k1' }, 0)).not.toBeNull();
    clearQuizResume();
    expect(sessionStorage.length).toBe(0);
  });

  it('never throws when storage does', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => saveQuizResume(CITY)).not.toThrow();
    spy.mockRestore();
    sessionStorage.setItem('lh.quizResume', '{not json');
    expect(peekQuizResume(MATCH)).toBeNull();
  });

  it('asks about the place, naming its city when known', () => {
    expect(quizAskText('Vizcaya', 'Miami')).toBe('About Vizcaya in Miami: What is it, and what is it about?');
    expect(quizAskText('Vizcaya')).toBe('About Vizcaya: What is it, and what is it about?');
  });
});
