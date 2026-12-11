import { waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { FindProvider } from '@contexts/find';
import FindBar from '@pages/review/components/find-bar';
import FindButton from '@pages/review/components/panel/find-button';
import { getElement, queryElement } from '../../../../support/elements';
import mountReview from '../../../../support/mount-review';

const mount = () => mountReview(
  <FindProvider>
    <FindButton />
    <FindBar />
  </FindProvider>,
);

const button = () => getElement('.panel__button--find');

describe('<FindButton>', () => {
  it('opens the find bar with the caret in its field', async () => {
    const { user } = await mount();
    expect(queryElement('.find')).toBeNull();
    expect(button()).toHaveAttribute('aria-pressed', 'false');
    await user.click(button());
    await waitFor(() => expect(getElement('.find__field')).toHaveFocus());
    expect(button()).toHaveAttribute('aria-pressed', 'true');
  });
});
