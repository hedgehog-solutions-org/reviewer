import { fireEvent, screen } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import EmailChip from '@components/email-chip';
import { atHome } from '../../support/app-state';
import renderApp from '../../support/render-app';

const LONG = 'someone.with.a.long.name@example.org';

const withClipboard = (writeText: (text: string) => Promise<void>) => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
};

describe('EmailChip', () => {
  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('shows the address shortened as text and the whole address as its title', () => {
    renderApp(<EmailChip email={LONG} />, { state: atHome() });
    const chip = screen.getByRole('button', { name: 'someone.wit…@example.org' });
    expect(chip).toHaveAttribute('title', LONG);
    expect(chip).toHaveAttribute('type', 'button');
  });

  it('keeps a short address whole', () => {
    renderApp(<EmailChip email="o@example.org" />, { state: atHome() });
    expect(screen.getByRole('button', { name: 'o@example.org' })).toBeInTheDocument();
  });

  it('wears the class it is given', () => {
    renderApp(<EmailChip email="o@example.org" className="browse__hit-email" />, { state: atHome() });
    expect(screen.getByRole('button')).toHaveClass('browse__hit-email');
  });

  it('is spoken as the words it is given', () => {
    renderApp(<EmailChip email="o@example.org" label="Ivan (o@example.org)" />, { state: atHome() });
    expect(screen.getByRole('button', { name: 'Ivan (o@example.org)' })).toHaveTextContent('o@example.org');
  });

  it('can be left out of the Tab order', () => {
    renderApp(<EmailChip email="o@example.org" tabIndex={-1} />, { state: atHome() });
    expect(screen.getByRole('button')).toHaveAttribute('tabindex', '-1');
  });

  it('shows an address as text, never as markup', () => {
    renderApp(<EmailChip email="<b>x</b>@e.org" />, { state: atHome() });
    expect(screen.getByRole('button').querySelector('b')).toBeNull();
  });

  it('a click copies the whole address and says Copied in the title for a moment', async () => {
    const writeText = vi.fn(async () => {});
    renderApp(<EmailChip email={LONG} />, { state: atHome() });
    withClipboard(writeText);
    const chip = screen.getByRole('button');
    fireEvent.click(chip);
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith(LONG);
    expect(chip).toHaveAttribute('title', 'Copied');
    await vi.advanceTimersByTimeAsync(1499);
    expect(chip).toHaveAttribute('title', 'Copied');
    await vi.advanceTimersByTimeAsync(1);
    expect(chip).toHaveAttribute('title', LONG);
  });

  it('says nothing is copied when neither way of copying works', async () => {
    renderApp(<EmailChip email={LONG} />, { state: atHome() });

    withClipboard(async () => {
      throw new Error('refused');
    });

    document.execCommand = vi.fn(() => false);
    fireEvent.click(screen.getByRole('button'));
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByRole('button')).toHaveAttribute('title', LONG);
    delete (document as { execCommand?: unknown }).execCommand;
  });

  it('a copy that finishes after the chip has gone changes nothing', async () => {
    let finish: () => void = () => {};
    const view = renderApp(<EmailChip email={LONG} />, { state: atHome() });

    withClipboard(() => new Promise<void>((resolve) => {
      finish = resolve;
    }));

    fireEvent.click(screen.getByRole('button'));
    view.unmount();
    finish();
    await vi.advanceTimersByTimeAsync(2000);
    expect(vi.getTimerCount()).toBe(0);
  });
});
