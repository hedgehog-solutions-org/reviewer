import { waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details } from '../../../../support/book-details';
import { allElements, getElement, queryElement } from '../../../../support/elements';
import mountDetails, { type DetailsMount, dialog } from '../../../../support/mount-details';
import { t } from '../../../../support/words';

const [FIRST, SECOND] = details().header.authors ?? [];
const FIRST_NAME = FIRST?.name;
const SECOND_NAME = SECOND?.name;
const NEW_AUTHOR = { name: 'Iryna', email: 'i@example.org' };
const OTHER_ROLE = 'photographer';
const MOVE_UP = '.details__author-button:not(.details__author-button--remove)';
const REMOVE = '.details__author-button--remove';

const rows = () => allElements('.details__author', dialog());

const opened = async (options: DetailsMount = {}) => {
  const mounted = await mountDetails(<DetailsDialog />, options);
  await waitFor(() => expect(rows().length).toBeGreaterThan(0));

  return mounted;
};

const row = (index: number) => rows()[index] as HTMLElement;
const nameOf = (index: number) => getElement<HTMLInputElement>('.details__input--author-name', row(index));
const emailOf = (index: number) => getElement<HTMLInputElement>('.details__input--author-email', row(index));
const addButton = () => getElement('.details__add-author', dialog());
const names = () => rows().map((_, index) => nameOf(index).value);

describe('<DetailsDialog>', () => {
  it('names each field of an author, the role, and the button that adds one, by its label', async () => {
    await opened();
    expect(nameOf(0)).toHaveAccessibleName(t('detailsLabelAuthorName'));
    expect(emailOf(0)).toHaveAccessibleName(t('detailsLabelAuthorEmail'));
    expect(getElement('.details__input--author-url', row(0))).toHaveAccessibleName(t('detailsLabelAuthorUrl'));
    expect(getElement('.details__select', row(0))).toHaveAccessibleName(t('detailsLabelAuthorRole'));
    expect(getElement(MOVE_UP, row(1))).toHaveAccessibleName(t('detailsAuthorUp'));
    expect(getElement(REMOVE, row(0))).toHaveAccessibleName(t('detailsAuthorRemove'));
    expect(addButton()).toHaveAccessibleName(t('detailsAuthorAdd'));
  });

  it('adding an author adds an empty row, the focus on its name', async () => {
    const { user } = await opened();
    await user.click(addButton());
    expect(names()).toEqual([FIRST_NAME, SECOND_NAME, '']);
    expect(nameOf(2)).toHaveFocus();
  });

  it('removing an author takes the row away, the focus on the button that adds one', async () => {
    const { user } = await opened();
    await user.click(getElement(REMOVE, row(0)));
    expect(names()).toEqual([SECOND_NAME]);
    expect(addButton()).toHaveFocus();
  });

  it('Move up puts an author above the one before, the focus staying with it', async () => {
    const { user } = await opened({
      read: details({
        header: {
          ...details().header,
          authors: [...(details().header.authors ?? []), NEW_AUTHOR],
        },
      }),
    });

    await user.click(getElement(MOVE_UP, row(2)));
    expect(names()).toEqual([FIRST_NAME, NEW_AUTHOR.name, SECOND_NAME]);
    expect(getElement(MOVE_UP, row(1))).toHaveFocus();
  });

  it('the first author cannot be moved up', async () => {
    await opened();
    expect(getElement(MOVE_UP, row(0))).not.toBeVisible();
  });

  it('an author the repository credited keeps the address, stays, and says why', async () => {
    await opened({ read: details({ credited: [0] }) });
    expect(emailOf(0)).toHaveAttribute('readonly');
    expect(queryElement(REMOVE, row(0))).toBeNull();
    expect(getElement('.details__credited', row(0)).textContent).toBe(t('detailsAuthorCredited'));
    expect(getElement('.details__credited', row(0))).toBeVisible();
  });

  it('a role the spec does not name is kept and shown as it is', async () => {
    const authors = [{ name: 'Olena', email: 'o@example.org', role: OTHER_ROLE }];
    await opened({ read: details({ header: { ...details().header, authors } }) });
    expect(getElement('.details__select', row(0))).toHaveValue(OTHER_ROLE);
  });

  it('says a problem of an author beside the value it is about', async () => {
    const { user } = await opened();
    await user.clear(emailOf(1));
    const email = emailOf(1).closest('.details__field') as HTMLElement;
    expect(getElement('.details__problem', email).textContent).toBe(t('detailsAuthorEmail'));
    expect(getElement('.details__problem', email)).toHaveAttribute('role', 'alert');
  });
});
