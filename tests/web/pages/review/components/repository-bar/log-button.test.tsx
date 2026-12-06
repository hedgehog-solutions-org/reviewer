import { fireEvent, screen } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { BookLogProvider } from '@contexts/book-log';
import { SyncProvider } from '@contexts/sync';
import BookLogDialog from '@pages/review/components/book-log-dialog';
import RepositoryBar from '@pages/review/components/repository-bar';
import { ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { linked } from '../../../../support/sync-views';

const LOG = 'GET /api/books/a/log';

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
      [LOG]: ok({ entries: [], next: null }),
    },
  },
);

describe('the bar\'s log button', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens the book\'s log', async () => {
    const { http } = await mount();
    fireEvent.click(await screen.findByRole('button', { name: 'History of changes' }));
    expect(await screen.findByRole('dialog', { name: 'History of changes · Births 1946' })).toBeInTheDocument();
    expect(http.calls.filter((call) => call.path === '/api/books/a/log')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  });
});
