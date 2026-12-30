import { describe, it, expect } from 'vitest';
import { maprProvider } from './aiModels.js';
describe('maprProvider switch', () => {
  it('spark only with switch and key, else Claude fallback', () => {
    expect(maprProvider({ MAPR_PROVIDER: 'spark', MODEL_API_KEY: 'k' })).toBe('spark');
    expect(maprProvider({ MAPR_PROVIDER: 'spark' })).toBe('claude');
    expect(maprProvider({ MODEL_API_KEY: 'k' })).toBe('claude');
    expect(maprProvider({})).toBe('claude');
  });

  it('reads the switch without case or stray spaces', () => {
    expect(maprProvider({ MAPR_PROVIDER: ' Spark ', MODEL_API_KEY: 'k' })).toBe('spark');
    expect(maprProvider({ MAPR_PROVIDER: 'SPARK', MODEL_API_KEY: 'k' })).toBe('spark');
    expect(maprProvider({ MAPR_PROVIDER: 'spark\n', MODEL_API_KEY: 'k' })).toBe('spark');
  });

  it('stays on Claude for an empty switch, another value, or a missing or blank key', () => {
    expect(maprProvider({ MAPR_PROVIDER: '', MODEL_API_KEY: 'k' })).toBe('claude');
    expect(maprProvider({ MAPR_PROVIDER: 'sparkle', MODEL_API_KEY: 'k' })).toBe('claude');
    expect(maprProvider({ MAPR_PROVIDER: 'Spark' })).toBe('claude');
    expect(maprProvider({ MAPR_PROVIDER: 'spark', MODEL_API_KEY: '' })).toBe('claude');
    expect(maprProvider({ MAPR_PROVIDER: 'spark', MODEL_API_KEY: '   ' })).toBe('claude');
  });
});
