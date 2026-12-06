import { waitFor, within } from '@testing-library/preact';
import {
  beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { DetailsChange } from '@typings/details';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details } from '../../../../support/book-details';
import { ok } from '../../../../support/fake-http';
import mountDetails, {
  type DetailsMount, SAVE, dialog, sent,
} from '../../../../support/mount-details';

const opened = async (options: DetailsMount = {}) => {
  const mounted = await mountDetails(<DetailsDialog />, options);
  await waitFor(() => expect(dialog().querySelector('.details__license')).not.toBeNull());

  return mounted;
};

const list = () => within(dialog()).getByRole('combobox', { name: /^Licence/ });
const other = () => dialog().querySelector('.details__input--license') as HTMLInputElement;
const withLicense = (license: string) => details({ header: { ...details().header, license } });

describe('the licence of the book-details form', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('a licence listed is chosen in the list, the field for another hidden', async () => {
    await opened();
    expect(list()).toHaveValue('CC-BY-4.0');
    expect(other()).not.toBeVisible();
  });

  it('a licence not listed is shown in its own field, Other chosen', async () => {
    await opened({ read: withLicense('LicenseRef-Archive') });
    expect(list()).toHaveValue('');
    expect(other()).toBeVisible();
    expect(other()).toHaveValue('LicenseRef-Archive');
  });

  it('choosing Other starts the licence with LicenseRef-, the focus in it', async () => {
    const { user } = await opened();
    await user.selectOptions(list(), 'Other…');
    expect(other()).toBeVisible();
    expect(other()).toHaveValue('LicenseRef-');
    expect(other()).toHaveFocus();
  });

  it('choosing a listed licence changes the details', async () => {
    const { user } = await opened();
    await user.selectOptions(list(), 'CC0-1.0');
    expect(within(dialog()).getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('a licence typed under Other is sent as typed', async () => {
    const { user, http } = await opened({ routes: { [SAVE]: ok({ version: 'v2' }) } });
    await user.selectOptions(list(), 'Other…');
    await user.type(other(), 'Archive');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Licence address' }), 'https://archive.example.org/terms');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent(http)).toHaveLength(1));
    expect(((sent(http)[0] as { body?: unknown } | undefined)?.body as DetailsChange).header.license).toBe('LicenseRef-Archive');
  });
});
