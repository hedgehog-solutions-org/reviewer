import { describe, expect, it } from 'vitest';

import { Translator } from '@i18n/translator';
import type { Repository } from '@typings/repository';
import RepositoryLabel from '@models/search/repository-label';
import { t } from '../../support/words';

const label = new RepositoryLabel(new Translator());

const NAME = 'Hedgehog Solutions Repository';
const ADDRESS = 'https://ged.hedgehogsolutions.org';
const OTHER_ADDRESS = 'https://ged.example.org';

const BUILT_IN: Repository = {
  address: ADDRESS,
  name: NAME,
  builtIn: true,
  account: null,
  protocol: null,
};

describe('RepositoryLabel', () => {
  it('the built-in repository is marked as such', () => {
    expect(label.of(BUILT_IN)).toBe(t('repositoryLabelBuiltIn', { name: NAME }));
  });

  it('any other repository carries its address beside the name it gave itself', () => {
    expect(label.of({ ...BUILT_IN, address: OTHER_ADDRESS, builtIn: false }))
      .toBe(t('repositoryLabel', { name: NAME, address: OTHER_ADDRESS }));
  });

  it('a repository imitating the built-in one\'s name still reads differently', () => {
    const imitation = label.of({
      ...BUILT_IN, address: 'https://ged.hedgehogsolutions.org.evil.example', builtIn: false,
    });

    expect(imitation).not.toBe(label.of(BUILT_IN));
  });

  it('only the server\'s flag makes a repository the built-in one, never its name or address', () => {
    expect(label.of({ ...BUILT_IN, builtIn: false }))
      .toBe(t('repositoryLabel', { name: NAME, address: ADDRESS }));
  });
});
