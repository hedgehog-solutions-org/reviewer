import { fireEvent } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { BookLogProvider } from '@contexts/book-log';
import { SyncProvider } from '@contexts/sync';
import BookLogDialog from '@pages/review/components/book-log-dialog';
import RepositoryBar from '@pages/review/components/repository-bar';
import { findElement, getElement } from '../../../../support/elements';
import { COMMITS, commitsPage } from '../../../../support/commit-routes';
import { ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { linked } from '../../../../support/sync-views';
import { t } from '../../../../support/words';

const BOOK_TITLE = 'Births 1946';

const mount = () => mountReview(
  <SyncProvider>
    <BookLogProvider>
      <RepositoryBar />
      <BookLogDialog />
    </BookLogProvider>
  </SyncProvider>,
  {
    routes: {
      'GET /api/books/a/sync': ok(linked()),
      'POST /api/books/a/sync/check': ok(linked()),
      'GET /api/repositories': ok({ repositories: [] }),
      [COMMITS]: commitsPage([]),
    },
  },
);

describe('<RepositoryBar>', () => {
  describe('the log button', () => {
    beforeEach(() => {
      Element.prototype.scrollIntoView = vi.fn();
    });

    afterEach(() => vi.restoreAllMocks());

    it('opens the book\'s log', async () => {
      const { http } = await mount();
      fireEvent.click(await findElement('.repository-bar__button--log'));
      const dialog = await findElement('.dialog.book-log');
      expect(getElement('.book-log__title', dialog).textContent).toBe(t('logTitle', { book: BOOK_TITLE }));
      expect(http.calls.filter((call) => call.path === '/api/books/a/commits')).toHaveLength(1);
      fireEvent.click(getElement('.book-log__close', dialog));
    });
  });
});
