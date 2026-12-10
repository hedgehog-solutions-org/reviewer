import {
  act, render,
} from '@testing-library/preact';
import { render as draw } from 'preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Skeleton from '@components/skeleton';
import { SHOW_DELAY_MS } from '@hooks/use-delay';
import { allElements, getElement, queryElement } from '../../support/elements';

const LOADING = 'Loading…';
const OPENING = 'Opening…';

const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

const root = () => getElement('.skeleton');
const rows = () => allElements('.skeleton__row');
const label = () => getElement('.skeleton__label');

describe('<Skeleton>', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says its label as a status, at once, to who cannot see its shape, which is for the eye only', () => {
    render(<Skeleton label={LOADING} />);
    expect(root()).toHaveAttribute('role', 'status');
    expect(root()).toHaveTextContent(LOADING);
    expect(label().textContent).toBe(LOADING);
    expect(label()).toHaveClass('skeleton__label');
    expect(getElement('.skeleton__rows')).toHaveAttribute('aria-hidden', 'true');
    expect(getElement('.skeleton__rows').textContent).toBe('');
  });

  it('is a status before it has its words, which come after it, so that they are read', () => {
    const container = document.createElement('div');
    document.body.append(container);
    draw(<Skeleton label={LOADING} />, container);
    const status = getElement('.skeleton', container);
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('');
    pass(100);
    expect(status).toHaveTextContent(LOADING);
    draw(null, container);
    container.remove();
  });

  it('says its words in the language it is given, when the place around says another', () => {
    render(<Skeleton label={OPENING} lang="en" />);
    expect(label()).toHaveAttribute('lang', 'en');
  });

  it('says its words in the language of the place around when it is given none', () => {
    render(<Skeleton label={LOADING} />);
    expect(label()).not.toHaveAttribute('lang');
  });

  it('without a label it is no status: the words are said elsewhere', () => {
    render(<Skeleton />);
    expect(root()).not.toHaveAttribute('role');
    expect(queryElement('.skeleton__label')).toBeNull();
    expect(getElement('.skeleton__rows')).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws three rows of one line unless told otherwise', () => {
    render(<Skeleton label={LOADING} />);
    expect(rows()).toHaveLength(3);

    rows().forEach((row) => {
      expect(allElements('.skeleton__line', row)).toHaveLength(1);
      expect(queryElement('.skeleton__block', row)).toBeNull();
    });
  });

  it('draws the rows and the lines it is asked for', () => {
    render(<Skeleton label={LOADING} rows={4} lines={3} />);
    expect(rows()).toHaveLength(4);
    rows().forEach((row) => expect(allElements('.skeleton__line', row)).toHaveLength(3));
  });

  it('a row can end in a block, as a field under its label', () => {
    render(<Skeleton label={LOADING} rows={2} block />);

    rows().forEach((row) => {
      expect(row.children).toHaveLength(2);
      expect(row.firstElementChild).toHaveClass('skeleton__line');
      expect(row.lastElementChild).toHaveClass('skeleton__block');
    });
  });

  it('holds its place but is not shown until the delay is over, so a fast load shows none', () => {
    render(<Skeleton label={LOADING} />);
    expect(root()).toHaveClass('skeleton--waiting');
    expect(rows()).toHaveLength(3);
    pass(SHOW_DELAY_MS - 1);
    expect(root()).toHaveClass('skeleton--waiting');
    pass(1);
    expect(root()).not.toHaveClass('skeleton--waiting');
    expect(rows()).toHaveLength(3);
  });

  it('a load that ends before the delay never showed it', () => {
    const { rerender } = render(<Skeleton label={LOADING} />);
    pass(SHOW_DELAY_MS - 1);
    rerender(<span />);
    pass(SHOW_DELAY_MS);
    expect(queryElement('.skeleton')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('has no layer of its own over its rows, so nothing is drawn across the gaps between them', () => {
    render(<Skeleton label={LOADING} rows={5} block />);
    const drawn = getElement('.skeleton__rows');
    expect(drawn.children).toHaveLength(5);
    expect([...drawn.children].every((child) => child.classList.contains('skeleton__row'))).toBe(true);
  });

  it('wears the class it is given beside its own, by which its place sizes its rows', () => {
    render(<Skeleton label={LOADING} className="history__skeleton" />);
    expect(root()).toHaveClass('skeleton', 'history__skeleton');
  });
});
