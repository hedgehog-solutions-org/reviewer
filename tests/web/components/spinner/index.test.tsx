import { act, render, screen } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Spinner from '@components/spinner';
import { SHOW_DELAY_MS } from '@hooks/use-delay';
import { getElement, queryElement } from '../../support/elements';

const LOADING = 'Loading…';
const PUSHING = 'Pushing…';

const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

const spinner = () => getElement('.spinner');

describe('<Spinner>', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is a progress of unknown length, named by its label', () => {
    render(<Spinner label={LOADING} />);
    expect(spinner().tagName).toBe('PROGRESS');
    expect(spinner()).toHaveAccessibleName(LOADING);
    expect(spinner()).not.toHaveAttribute('value');
    expect(spinner()).not.toHaveAttribute('aria-hidden');
  });

  it('without a label is decoration beside the words that say the wait: no one hears it', () => {
    render(
      <button type="button" className="probe__push">
        <Spinner />
        {PUSHING}
      </button>,
    );

    expect(spinner()).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(getElement('.probe__push')).toHaveAccessibleName(PUSHING);
  });

  it('holds its place but is not shown until the delay is over, so a fast wait shows none', () => {
    render(<Spinner />);
    expect(spinner()).toHaveClass('spinner--waiting');
    pass(SHOW_DELAY_MS - 1);
    expect(spinner()).toHaveClass('spinner--waiting');
    pass(1);
    expect(spinner()).not.toHaveClass('spinner--waiting');
  });

  it('a wait that ends before the delay never showed it', () => {
    const { rerender } = render(<Spinner />);
    pass(SHOW_DELAY_MS - 1);
    rerender(<span />);
    pass(SHOW_DELAY_MS);
    expect(queryElement('.spinner')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('set in a line of words it keeps a gap before them; alone it has none', () => {
    const { rerender } = render(<Spinner inline />);
    expect(spinner()).toHaveClass('spinner--inline');
    rerender(<Spinner />);
    expect(spinner()).not.toHaveClass('spinner--inline');
  });

  it('wears the class it is given beside its own', () => {
    render(<Spinner className="repository-bar__spinner" />);
    expect(spinner()).toHaveClass('spinner', 'repository-bar__spinner');
  });
});
