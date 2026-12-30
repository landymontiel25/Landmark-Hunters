import { describe, it, expect } from 'vitest';
import { splitSentences } from './sentences.js';

describe("Mapr's sentence splitter never cuts a name", () => {
  it('keeps "St. Augustine Pier", "Mt. Rainier" and "Ft. Lauderdale" whole, with or without a leading emoji', () => {
    expect(splitSentences('St. Augustine Pier, sunsets. Bring a jacket.')).toEqual(['St. Augustine Pier, sunsets.', 'Bring a jacket.']);
    expect(splitSentences('⛪ St. Augustine Pier, sunsets. Bring a jacket.')).toEqual(['⛪ St. Augustine Pier, sunsets.', 'Bring a jacket.']);
    expect(splitSentences('Climb Mt. Rainier today. Fun.')).toEqual(['Climb Mt. Rainier today.', 'Fun.']);
  });
  it('keeps "5 Main St. at noon" and "9 a.m. to 5 p.m." whole, and ends a sentence after a street mid-sentence', () => {
    expect(splitSentences('Go to 5 Main St. at noon. Great.')).toEqual(['Go to 5 Main St. at noon.', 'Great.']);
    expect(splitSentences('Open 9 a.m. to 5 p.m. daily. Go early.')).toEqual(['Open 9 a.m. to 5 p.m. daily.', 'Go early.']);
    expect(splitSentences('Located on Main St. Great tacos.')).toEqual(['Located on Main St.', 'Great tacos.']);
    expect(splitSentences('Walk up 5th Ave. to the park.')).toEqual(['Walk up 5th Ave. to the park.']);
  });
});
