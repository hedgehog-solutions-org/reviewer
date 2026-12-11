import { waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { DetailsProvider } from '@contexts/details';
import { SyncProvider } from '@contexts/sync';
import type { RawAnswer } from '@api/answer';
import { DetailsField } from '@models/details/details-model';
import DetailsDialog from '@pages/review/components/details-dialog';
import DetailsButton from '@pages/review/components/panel/details-button';
import { details } from '../../../../support/book-details';
import deferred from '../../../../support/deferred';
import { inputOf } from '../../../../support/details-fields';
import { findElement, getElement, queryElement } from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { LOCAL } from '../../../../support/sync-views';
import { t } from '../../../../support/words';

const BOOK = details();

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
      'GET /api/books/a/details': ok(BOOK),
      ...routes,
    },
  },
);

const button = () => getElement('.panel__button--details');
const title = () => inputOf(DetailsField.Title);

describe('<DetailsButton>', () => {
  it('opens the details of the open book', async () => {
    const { user } = await mount();
    expect(button()).toHaveAccessibleName(t('detailsOpen'));
    await user.click(button());
    await findElement('.dialog.details');
    await waitFor(() => expect(title()).toHaveValue(BOOK.header.title));
  });

  it('cannot be pressed while the form is open', async () => {
    const late = deferred<RawAnswer>();
    const { user } = await mount({ 'GET /api/books/a/details': () => late.promise });
    await user.click(button());
    await findElement('.dialog.details');
    expect(button()).toBeDisabled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(button()).toBeEnabled());
  });

  it('has the focus again once the form is closed', async () => {
    const { user } = await mount();
    button().focus();
    await user.keyboard('{Enter}');
    await findElement('.dialog.details');
    await waitFor(() => expect(title()).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(queryElement('.dialog.details')).toBeNull());
    await waitFor(() => expect(button()).toHaveFocus());
  });
});
