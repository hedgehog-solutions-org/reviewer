import { describe, expect, it } from 'vitest';
import searchStatus, { type StatusSources } from '@contexts/search/search-status';
import translatorFor from '@i18n/translator-for';
import type BrowseModel from '@models/search/browse-model';
import { t } from '../../support/words';

const i18n = translatorFor('en');

const model = (more: Partial<BrowseModel> = {}) => ({
  loading: false, failure: null, empty: null, ...more,
}) as BrowseModel;

const sources = (more: Partial<StatusSources> = {}): StatusSources => ({
  listFailure: null, listed: true, openFailure: null, active: model(), ...more,
});

describe('searchStatus', () => {
  it('is a wait, not an error, while the repositories are read', () => {
    expect(searchStatus(i18n, sources({ listed: false }))).toEqual({
      text: t('repositoriesLoading'), error: false, retry: false, loading: true,
    });
  });

  it('is a wait, not an error, while a search runs', () => {
    expect(searchStatus(i18n, sources({ active: model({ loading: true }) }))).toEqual({
      text: t('browseLoading'), error: false, retry: false, loading: true,
    });
  });

  it('a list that was not read is an error to retry, and no wait', () => {
    expect(searchStatus(i18n, sources({ listFailure: 'Nope.', listed: false }))).toEqual({
      text: 'Nope.', error: true, retry: true, loading: false,
    });
  });

  it('a book that did not open is an error, and no wait though a search runs', () => {
    const active = model({ loading: true });

    expect(searchStatus(i18n, sources({ openFailure: 'Gone.', active }))).toEqual({
      text: 'Gone.', error: true, retry: false, loading: false,
    });
  });

  it('a search that failed says why, with Retry when the model offers it', () => {
    const active = model({ failure: { text: 'Unreachable.', retry: true } });

    expect(searchStatus(i18n, sources({ active }))).toEqual({
      text: 'Unreachable.', error: true, retry: true, loading: false,
    });
  });

  it('a search that found nothing says so, as no error and no wait', () => {
    expect(searchStatus(i18n, sources({ active: model({ empty: t('browseNothing') }) }))).toEqual({
      text: t('browseNothing'), error: false, retry: false, loading: false,
    });
  });

  it('is nothing once there are results', () => {
    expect(searchStatus(i18n, sources())).toBeNull();
  });
});
