import { act, render, screen } from '@testing-library/preact';
import { render as draw } from 'preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Skeleton from '@components/skeleton';
import { SHOW_DELAY_MS } from '@hooks/use-delay';

const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

const rootOf = (container: Element) => container.querySelector<HTMLElement>('.skeleton')!;
const rowsOf = (container: Element) => [...container.querySelectorAll('.skeleton__row')];

describe('Skeleton', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says its label as a status, at once, to who cannot see its shape', () => {
    render(<Skeleton label="Loading…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByText('Loading…')).toHaveClass('skeleton__label');
  });

  it('is a status before it has its words, which come after it, so that they are read', () => {
    const container = document.createElement('div');
    document.body.append(container);
    draw(<Skeleton label="Loading…" />, container);
    const status = container.querySelector('[role="status"]')!;
    expect(status).toHaveTextContent('');
    pass(100);
    expect(status).toHaveTextContent('Loading…');
    draw(null, container);
    container.remove();
  });

  it('says its words in the language it is given, when the place around says another', () => {
    render(<Skeleton label="Opening…" lang="en" />);
    expect(screen.getByText('Opening…')).toHaveAttribute('lang', 'en');
  });

  it('says its words in the language of the place around when it is given none', () => {
    render(<Skeleton label="Loading…" />);
    expect(screen.getByText('Loading…')).not.toHaveAttribute('lang');
  });

  it('its rows are drawn for the eye only', () => {
    const { container } = render(<Skeleton label="Loading…" />);
    const rows = container.querySelector('.skeleton__rows')!;
    expect(rows).toHaveAttribute('aria-hidden', 'true');
    expect(rows.textContent).toBe('');
  });

  it('without a label it is no status: the words are said elsewhere', () => {
    const { container } = render(<Skeleton />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelector('.skeleton__label')).toBeNull();
    expect(container.querySelector('.skeleton__rows')).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws three rows of one line unless told otherwise', () => {
    const { container } = render(<Skeleton label="Loading…" />);
    expect(rowsOf(container)).toHaveLength(3);

    rowsOf(container).forEach((row) => {
      expect(row.querySelectorAll('.skeleton__line')).toHaveLength(1);
      expect(row.querySelector('.skeleton__block')).toBeNull();
    });
  });

  it('draws the rows and the lines it is asked for', () => {
    const { container } = render(<Skeleton label="Loading…" rows={4} lines={3} />);
    expect(rowsOf(container)).toHaveLength(4);
    rowsOf(container).forEach((row) => expect(row.querySelectorAll('.skeleton__line')).toHaveLength(3));
  });

  it('a row can end in a block, as a field under its label', () => {
    const { container } = render(<Skeleton label="Loading…" rows={2} block />);

    rowsOf(container).forEach((row) => {
      expect(row.children).toHaveLength(2);
      expect(row.firstElementChild).toHaveClass('skeleton__line');
      expect(row.lastElementChild).toHaveClass('skeleton__block');
    });
  });

  it('holds its place but is not shown until the delay is over, so a fast load shows none', () => {
    const { container } = render(<Skeleton label="Loading…" />);
    expect(rootOf(container)).toHaveClass('skeleton--waiting');
    expect(rowsOf(container)).toHaveLength(3);
    pass(SHOW_DELAY_MS - 1);
    expect(rootOf(container)).toHaveClass('skeleton--waiting');
    pass(1);
    expect(rootOf(container)).not.toHaveClass('skeleton--waiting');
    expect(rowsOf(container)).toHaveLength(3);
  });

  it('a load that ends before the delay never showed it', () => {
    const { container, rerender } = render(<Skeleton label="Loading…" />);
    pass(SHOW_DELAY_MS - 1);
    rerender(<span />);
    pass(SHOW_DELAY_MS);
    expect(container.querySelector('.skeleton')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('has no layer of its own over its rows, so nothing is drawn across the gaps between them', () => {
    const { container } = render(<Skeleton label="Loading…" rows={5} block />);
    const rows = container.querySelector('.skeleton__rows')!;
    expect(rows.children).toHaveLength(5);
    expect([...rows.children].every((child) => child.classList.contains('skeleton__row'))).toBe(true);
  });

  it('wears the class it is given beside its own, by which its place sizes its rows', () => {
    const { container } = render(<Skeleton label="Loading…" className="history__skeleton" />);
    expect(rootOf(container)).toHaveClass('skeleton', 'history__skeleton');
  });
});
