import { waitFor } from '@testing-library/preact';
import {
  beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { DetailsChange } from '@typings/details';
import { DetailsField } from '@models/details/details-model';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details } from '../../../../support/book-details';
import { inputOf } from '../../../../support/details-fields';
import { getElement, queryElement } from '../../../../support/elements';
import { ok } from '../../../../support/fake-http';
import mountDetails, {
  type DetailsMount, SAVE, dialog, sent,
} from '../../../../support/mount-details';
import { t } from '../../../../support/words';

const LISTED = 'CC-BY-4.0';
const OTHER_LISTED = 'CC0-1.0';
const UNLISTED = 'LicenseRef-Archive';
const TYPED = 'Archive';
const ADDRESS = 'https://archive.example.org/terms';

const opened = async (options: DetailsMount = {}) => {
  const mounted = await mountDetails(<DetailsDialog />, options);
  await waitFor(() => expect(queryElement('.details__license', dialog())).not.toBeNull());

  return mounted;
};

const list = () => getElement<HTMLSelectElement>('.details__select--license', dialog());
const other = () => getElement<HTMLInputElement>('.details__input--license', dialog());
const withLicense = (license: string) => details({ header: { ...details().header, license } });

describe('<DetailsDialog>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('a licence listed is chosen in the list, the field for another hidden', async () => {
    await opened();
    expect(list()).toHaveValue(LISTED);
    expect(other()).not.toBeVisible();
  });

  it('a licence not listed is shown in its own field, Other chosen', async () => {
    await opened({ read: withLicense(UNLISTED) });
    expect(list()).toHaveValue('');
    expect(other()).toBeVisible();
    expect(other()).toHaveValue(UNLISTED);
  });

  it('choosing Other starts the licence with LicenseRef-, the focus in it', async () => {
    const { user } = await opened();
    await user.selectOptions(list(), t('detailsLicenseOther'));
    expect(other()).toBeVisible();
    expect(other()).toHaveValue('LicenseRef-');
    expect(other()).toHaveFocus();
  });

  it('choosing a listed licence changes the details', async () => {
    const { user } = await opened();
    await user.selectOptions(list(), OTHER_LISTED);
    expect(getElement('.details__save', dialog())).toBeEnabled();
  });

  it('a licence typed under Other is sent as typed', async () => {
    const { user, http } = await opened({ routes: { [SAVE]: ok({ version: 'v2' }) } });
    await user.selectOptions(list(), t('detailsLicenseOther'));
    await user.type(other(), TYPED);
    await user.type(inputOf(DetailsField.LicenseUrl), ADDRESS);
    await user.click(getElement('.details__save', dialog()));
    await waitFor(() => expect(sent(http)).toHaveLength(1));
    const [request] = sent(http) as { body?: unknown }[];
    expect((request?.body as DetailsChange).header.license).toBe(UNLISTED);
  });
});
