import { describe, expect, it } from 'vitest';

import { Translator } from '@i18n/translator';
import type { Repository } from '@typings/repository';
import RepositoryLabel from '@models/search/repository-label';

const label = new RepositoryLabel(new Translator());

const BUILT_IN: Repository = {
  address: 'https://ged.hedgehogsolutions.org',
  name: 'Hedgehog Solutions Repository',
  builtIn: true,
  account: null,
};

describe('RepositoryLabel', () => {
  it('the built-in repository is marked as such', () => {
    expect(label.of(BUILT_IN)).toBe('Hedgehog Solutions Repository (built-in)');
  });

  it('any other repository carries its address beside the name it gave itself', () => {
    expect(label.of({ ...BUILT_IN, address: 'https://ged.example.org', builtIn: false }))
      .toBe('Hedgehog Solutions Repository — https://ged.example.org');
  });

  it('a repository imitating the built-in one\'s name still reads differently', () => {
    const imitation = label.of({
      ...BUILT_IN, address: 'https://ged.hedgehogsolutions.org.evil.example', builtIn: false,
    });

    expect(imitation).not.toBe(label.of(BUILT_IN));
  });

  it('only the server\'s flag makes a repository the built-in one, never its name or address', () => {
    expect(label.of({ ...BUILT_IN, builtIn: false }))
      .toBe('Hedgehog Solutions Repository — https://ged.hedgehogsolutions.org');
  });
});
