import { describe, expect, it } from 'vitest';
import rulesUrl from '@domain/rules-url';

describe('rulesUrl()', () => {
  it('puts the rules of a repository at /v1/rules of its address', () => {
    expect(rulesUrl('https://ged.example.org')).toBe('https://ged.example.org/v1/rules');
    expect(rulesUrl('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787/v1/rules');
  });
});
