import { describe, it, expect } from 'vitest';
import { maprProvider } from './aiModels.js';
describe('maprProvider switch', () => {
  it('spark only with switch and key, else Claude fallback', () => {
    expect(maprProvider({ MAPR_PROVIDER: 'spark', MODEL_API_KEY: 'k' })).toBe('spark');
    expect(maprProvider({ MAPR_PROVIDER: 'spark' })).toBe('claude');
    expect(maprProvider({ MODEL_API_KEY: 'k' })).toBe('claude');
    expect(maprProvider({})).toBe('claude');
  });
});
