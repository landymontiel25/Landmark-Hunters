import { describe, expect, it } from 'vitest';
import { hasMarkup, isPlainText } from './userText.js';

describe('user text is plain text', () => {
  it('flags HTML-like tags', () => {
    for (const s of ['<script>alert(1)</script>', 'hi <img src=x onerror=alert(1)>', '</b>', '<!-- x -->', '<?php']) expect(hasMarkup(s), s).toBe(true);
  });
  it('lets normal text through, "<3" and "a < b" included', () => {
    for (const s of ['Go early, the line wraps the block.', 'I <3 this place', 'a < b and 3 > 2', 'Café, crêpes & 🍦', 'Line one\nLine two\tok']) {
      expect(hasMarkup(s), s).toBe(false);
      expect(isPlainText(s), s).toBe(true);
    }
  });
  it('refuses control characters and non-strings', () => {
    expect(isPlainText('bell\u0007')).toBe(false);
    expect(isPlainText(null)).toBe(false);
  });
});
