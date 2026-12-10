import { act, render, screen } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Spinner from '@components/spinner';
import { SHOW_DELAY_MS } from '@hooks/use-delay';

const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

const spinnerOf = (container: Element) => container.querySelector<HTMLProgressElement>('.spinner')!;

describe('Spinner', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is a progress of unknown length, named by its label', () => {
    render(<Spinner label="Loading…" />);
    const spinner = screen.getByRole('progressbar', { name: 'Loading…' });
    expect(spinner.tagName).toBe('PROGRESS');
    expect(spinner).not.toHaveAttribute('value');
    expect(spinner).not.toHaveAttribute('aria-hidden');
  });

  it('without a label is decoration beside the words that say the wait: no one hears it', () => {
    const { container } = render(
      <button type="button">
        <Spinner />
        Pushing…
      </button>,
    );

    expect(spinnerOf(container)).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pushing…' })).toBeInTheDocument();
  });

  it('holds its place but is not shown until the delay is over, so a fast wait shows none', () => {
    const { container } = render(<Spinner />);
    expect(spinnerOf(container)).toHaveClass('spinner--waiting');
    pass(SHOW_DELAY_MS - 1);
    expect(spinnerOf(container)).toHaveClass('spinner--waiting');
    pass(1);
    expect(spinnerOf(container)).not.toHaveClass('spinner--waiting');
  });

  it('a wait that ends before the delay never showed it', () => {
    const { container, rerender } = render(<Spinner />);
    pass(SHOW_DELAY_MS - 1);
    rerender(<span />);
    pass(SHOW_DELAY_MS);
    expect(container.querySelector('.spinner')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('set in a line of words it keeps a gap before them', () => {
    const { container } = render(<Spinner inline />);
    expect(spinnerOf(container)).toHaveClass('spinner--inline');
  });

  it('alone it has no gap', () => {
    const { container } = render(<Spinner />);
    expect(spinnerOf(container)).not.toHaveClass('spinner--inline');
  });

  it('wears the class it is given beside its own', () => {
    const { container } = render(<Spinner className="repository-bar__spinner" />);
    expect(spinnerOf(container)).toHaveClass('spinner', 'repository-bar__spinner');
  });
});
