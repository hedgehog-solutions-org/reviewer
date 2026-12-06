import { screen, waitFor, within } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { DetailsProvider } from '@contexts/details';
import { SyncProvider } from '@contexts/sync';
import type { RawAnswer } from '@api/answer';
import DetailsDialog from '@pages/review/components/details-dialog';
import DetailsButton from '@pages/review/components/panel/details-button';
import { details } from '../../../../support/book-details';
import deferred from '../../../../support/deferred';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { LOCAL } from '../../../../support/sync-views';

const mount = (routes: Readonly<Record<string, Route>> = {}) => mountReview(
  <SyncProvider>
    <DetailsProvider>
      <DetailsButton />
      <DetailsDialog />
    </DetailsProvider>
  </SyncProvider>,
  {
    routes: {
      'GET /api/books/a/sync': ok(LOCAL),
      'GET /api/repositories': ok({ repositories: [] }),
      'GET /api/books/a/details': ok(details()),
      ...routes,
    },
  },
);

const button = () => screen.getByRole('button', { name: 'Book details' });

describe('the book-details button', () => {
  it('opens the details of the open book', async () => {
    const { user } = await mount();
    await user.click(button());
    const form = await screen.findByRole('dialog', { name: 'Book details' });
    await waitFor(() => expect(within(form).getAllByRole('textbox', { name: 'Title' })[0]).toHaveValue('Тестова книга'));
  });

  it('cannot be pressed while the form is open', async () => {
    const late = deferred<RawAnswer>();
    const { user } = await mount({ 'GET /api/books/a/details': () => late.promise });
    await user.click(button());
    await screen.findByRole('dialog');
    expect(button()).toBeDisabled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(button()).toBeEnabled());
  });

  it('has the focus again once the form is closed', async () => {
    const { user } = await mount();
    button().focus();
    await user.keyboard('{Enter}');
    const form = await screen.findByRole('dialog');
    await waitFor(() => expect(within(form).getAllByRole('textbox', { name: 'Title' })[0]).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(button()).toHaveFocus());
  });
});
