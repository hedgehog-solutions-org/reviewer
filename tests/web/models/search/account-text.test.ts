import { describe, expect, it } from 'vitest';

import AccountText from '@models/search/account-text';

describe('AccountText', () => {
  it('an address that fits is shown whole', () => {
    expect(AccountText.short('olena@example.org')).toBe('olena@example.org');
  });

  it('a long address is cut in its name and its domain stays whole', () => {
    expect(AccountText.short('olena_olexandrivna@gmail.com')).toBe('olena_olexand…@gmail.com');
  });

  it('at least three characters of the name stay, whatever the domain', () => {
    expect(AccountText.short('olena@a-very-long-archive-domain.example.org'))
      .toBe('ole…@a-very-long-archive-domain.example.org');
  });

  it('a long text without @ is cut at its end', () => {
    expect(AccountText.short('x'.repeat(30))).toBe(`${'x'.repeat(23)}…`);
  });

  it('an address shorter than the length asked for is shown whole', () => {
    expect(AccountText.short('olena_olexandrivna@gmail.com', 40)).toBe('olena_olexandrivna@gmail.com');
  });

  it('a person is named with the address beside the name', () => {
    expect(AccountText.of('Olena', 'olena@example.org')).toBe('Olena (olena@example.org)');
  });

  it('a person with no address is named alone', () => {
    expect(AccountText.of('Olena', null)).toBe('Olena');
    expect(AccountText.of('Olena', undefined)).toBe('Olena');
    expect(AccountText.of('Olena', '')).toBe('Olena');
  });

  it('a long address beside a name is shortened', () => {
    expect(AccountText.of('Olena', 'olena_olexandrivna@gmail.com')).toBe('Olena (olena_olexand…@gmail.com)');
  });
});
