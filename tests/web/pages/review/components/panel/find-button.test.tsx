import { screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { FindProvider } from '@contexts/find';
import FindBar from '@pages/review/components/find-bar';
import FindButton from '@pages/review/components/panel/find-button';
import mountReview from '../../../../support/mount-review';

const mount = () => mountReview(
  <FindProvider>
    <FindButton />
    <FindBar />
  </FindProvider>,
);

const button = () => screen.getByRole('button', { name: /^Find in the book \(/ });

describe('the find button', () => {
  it('opens the find bar with the caret in its field', async () => {
    const { user } = await mount();
    expect(screen.queryByRole('search')).toBeNull();
    expect(button()).toHaveAttribute('aria-pressed', 'false');
    await user.click(button());
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Find in the book' })).toHaveFocus());
    expect(button()).toHaveAttribute('aria-pressed', 'true');
  });
});
