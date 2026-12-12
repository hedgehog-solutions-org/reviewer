import { describe, expect, it } from 'vitest';
import speaksRules from '@domain/protocol';

describe('speaksRules()', () => {
  it('1.1 and the 1.x after it have a rules page', () => {
    ['1.1', '1.2', '1.10'].forEach((protocol) => expect(speaksRules(protocol), protocol).toBe(true));
  });

  it('1.0, another major version and what is not a version have none', () => {
    ['1.0', '1.00', '2.0', '2.1', '1', '1.1.1', '1.x', ' 1.1', ''].forEach((protocol) => {
      expect(speaksRules(protocol), protocol).toBe(false);
    });
  });

  it('a repository that has not been asked has none', () => {
    expect(speaksRules(null)).toBe(false);
  });
});
