import { waitFor, within } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details } from '../../../../support/book-details';
import mountDetails, { type DetailsMount, dialog } from '../../../../support/mount-details';

const opened = async (options: DetailsMount = {}) => {
  const mounted = await mountDetails(<DetailsDialog />, options);
  await waitFor(() => expect(dialog().querySelector('.details__author')).not.toBeNull());

  return mounted;
};

const rows = () => [...dialog().querySelectorAll<HTMLElement>('.details__author')];
const row = (index: number) => rows()[index] as HTMLElement;
const named = (index: number, name: string) => within(row(index)).getByRole('textbox', { name });
const pressed = (index: number, name: string) => within(row(index)).getByRole('button', { name });

const names = () => rows().map((each) => within(each).getByRole('textbox', { name: 'Name' }))
  .map((input) => (input as HTMLInputElement).value);

describe('the authors of the book-details form', () => {
  it('adding an author adds an empty row, the focus on its name', async () => {
    const { user } = await opened();
    await user.click(within(dialog()).getByRole('button', { name: 'Add an author' }));
    expect(names()).toEqual(['Olena Example', 'Bohdan', '']);
    expect(named(2, 'Name')).toHaveFocus();
  });

  it('removing an author takes the row away, the focus on Add an author', async () => {
    const { user } = await opened();
    await user.click(pressed(0, 'Remove'));
    expect(names()).toEqual(['Bohdan']);
    expect(within(dialog()).getByRole('button', { name: 'Add an author' })).toHaveFocus();
  });

  it('Move up puts an author above the one before, the focus staying with it', async () => {
    const { user } = await opened({
      read: details({
        header: {
          ...details().header,
          authors: [...(details().header.authors ?? []), { name: 'Iryna', email: 'i@example.org' }],
        },
      }),
    });

    await user.click(pressed(2, 'Move up'));
    expect(names()).toEqual(['Olena Example', 'Iryna', 'Bohdan']);
    expect(pressed(1, 'Move up')).toHaveFocus();
  });

  it('the first author cannot be moved up', async () => {
    await opened();
    expect(within(row(0)).getByText('Move up')).not.toBeVisible();
  });

  it('an author the repository credited keeps the address, stays, and says why', async () => {
    await opened({ read: details({ credited: [0] }) });
    expect(named(0, 'E-mail address')).toHaveAttribute('readonly');
    expect(within(row(0)).queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(within(row(0)).getByText(/Credited by the repository/)).toBeVisible();
  });

  it('a role the spec does not name is kept and shown as it is', async () => {
    const authors = [{ name: 'Olena', email: 'o@example.org', role: 'photographer' }];
    await opened({ read: details({ header: { ...details().header, authors } }) });
    expect(within(row(0)).getByRole('combobox', { name: 'Role' })).toHaveValue('photographer');
  });

  it('says a problem of an author beside the value it is about', async () => {
    const { user } = await opened();
    await user.clear(named(1, 'E-mail address'));
    const email = named(1, 'E-mail address').closest('.details__field') as HTMLElement;
    expect(within(email).getByRole('alert')).toHaveTextContent('An e-mail address, like name@example.org');
  });
});
