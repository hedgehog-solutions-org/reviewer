import { describe, expect, it } from 'vitest';
import type { Part } from '@typings/book';
import PartMeta from '@pages/review/models/part-meta';

const part = (more: Partial<Part> = {}): Part => ({
  id: 'p1',
  fields: [],
  records: [
    { id: 'r1', scans: [], fields: {} },
    { id: 'r2', scans: [], fields: {} },
    { id: 'r3', scans: [], fields: {} },
  ],
  ...more,
});

describe('PartMeta', () => {
  it('a part says how many of its records are ticked as done, out of how many', () => {
    expect(PartMeta.of(part(), new Set(['r1', 'r3', 'elsewhere']))).toBe('2 / 3');
  });

  it('a part with its own place and years says them first', () => {
    const own = part({ place: 'Lviv', yearFrom: 1946, yearTo: 1948 });
    expect(PartMeta.of(own, new Set())).toBe('Lviv · 1946–1948 · 0 / 3');
  });

  it('a part named after its place does not say the place again', () => {
    const own = part({
      title: 'Lviv', place: 'Lviv', yearFrom: 1946, yearTo: 1948,
    });

    expect(PartMeta.of(own, new Set())).toBe('1946–1948 · 0 / 3');
  });

  it('a part of one year says it once', () => {
    expect(PartMeta.of(part({ yearFrom: 1946, yearTo: 1946 }), new Set())).toBe('1946 · 0 / 3');
  });

  it('a part with no place or years says only its count', () => {
    expect(PartMeta.of(part({ place: '', yearFrom: 1946 }), new Set(['r2']))).toBe('1 / 3');
  });
});
