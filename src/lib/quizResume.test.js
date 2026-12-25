// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { clearQuizResume, peekQuizResume, quizAskText, QUIZ_RESUME_MAX_AGE_MS, saveQuizResume, takeQuizResume } from './quizResume';

const MATCH = { kind: 'city', path: '/trivia/miami' };

beforeEach(() => sessionStorage.clear());

describe('quizResume (Ask Mapr from a quiz, owner 2026-12-25)', () => {
  it('keeps one snapshot, restored once', () => {
    saveQuizResume({ kind: 'city', path: '/trivia/miami', index: 3 }, 1000);
    expect(peekQuizResume(MATCH, 2000)).toMatchObject({ index: 3, savedAt: 1000 });
    expect(takeQuizResume(MATCH, 2000)).toMatchObject({ index: 3 });
    expect(takeQuizResume(MATCH, 2000)).toBeNull();
  });

  it('a new one replaces the last', () => {
    saveQuizResume({ kind: 'city', path: '/trivia/miami', index: 1 }, 1000);
    saveQuizResume({ kind: 'city', path: '/trivia/miami', index: 2 }, 1000);
    expect(takeQuizResume(MATCH, 1000).index).toBe(2);
  });

  it('lasts 30 minutes, then is dropped', () => {
    expect(QUIZ_RESUME_MAX_AGE_MS).toBe(30 * 60 * 1000);
    saveQuizResume({ kind: 'city', path: '/trivia/miami' }, 0);
    expect(peekQuizResume(MATCH, QUIZ_RESUME_MAX_AGE_MS)).not.toBeNull();
    expect(peekQuizResume(MATCH, QUIZ_RESUME_MAX_AGE_MS + 1)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('only matches its own kind and path, and leaves others alone', () => {
    saveQuizResume({ kind: 'landmark', path: '/landmarks' }, 0);
    expect(peekQuizResume(MATCH, 0)).toBeNull();
    expect(peekQuizResume({ kind: 'landmark', path: '/landmarks?x=1' }, 0)).toBeNull();
    expect(peekQuizResume({ kind: 'landmark', path: '/landmarks' }, 0)).not.toBeNull();
    clearQuizResume();
    expect(sessionStorage.length).toBe(0);
  });

  it('never throws when storage does', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => saveQuizResume({ kind: 'city', path: '/trivia/miami' })).not.toThrow();
    spy.mockRestore();
    sessionStorage.setItem('lh.quizResume', '{not json');
    expect(peekQuizResume(MATCH)).toBeNull();
  });

  it('asks about the place, naming its city when known', () => {
    expect(quizAskText('Vizcaya', 'Miami')).toBe('About Vizcaya in Miami: What is it, and what is it about?');
    expect(quizAskText('Vizcaya')).toBe('About Vizcaya: What is it, and what is it about?');
  });
});
