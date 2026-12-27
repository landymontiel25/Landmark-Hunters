import { describe, it, expect } from 'vitest';
import { parseChatImage } from './plan-ai.js';

describe('parseChatImage', () => {
  it('accepts a jpeg data URL as an image block', () => {
    expect(parseChatImage('data:image/jpeg;base64,aGVsbG8=')).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: 'aGVsbG8=' },
    });
  });
  it('rejects non-images and oversized payloads', () => {
    expect(parseChatImage('data:text/html;base64,aGVsbG8=')).toBeNull();
    expect(parseChatImage('https://example.com/x.jpg')).toBeNull();
    expect(parseChatImage(`data:image/png;base64,${'A'.repeat(1200001)}`)).toBeNull();
    expect(parseChatImage(null)).toBeNull();
  });
});
