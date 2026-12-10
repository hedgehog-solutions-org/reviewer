import { fireEvent } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import EmailChip from '@components/email-chip';
import { appState } from '../../support/app-state';
import renderApp from '../../support/render-app';
import tipOf from '../../support/tips';
import { t } from '../../support/words';
import { getElement } from '../../support/elements';

const LONG = 'someone.with.a.long.name@example.org';
const LONG_SHORTENED = 'someone.wit…@example.org';
const SHORT = 'o@example.org';
const SPOKEN = 'Ivan (o@example.org)';
const MARKUP = '<b>x</b>@e.org';

const withClipboard = (writeText: (text: string) => Promise<void>) => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
};

const chip = () => getElement('.email-chip');

describe('<EmailChip>', () => {
  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('a click copies the whole address of the shortened chip, and its tip says Copied for a moment', async () => {
    const writeText = vi.fn(async () => {});
    renderApp(<EmailChip email={LONG} />, { state: appState() });
    withClipboard(writeText);
    expect(chip().textContent).toBe(LONG_SHORTENED);
    expect(tipOf(chip())).toBe(LONG);
    expect(chip()).toHaveAttribute('type', 'button');
    fireEvent.click(chip());
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith(LONG);
    expect(tipOf(chip())).toBe(t('lineCopied'));
    await vi.advanceTimersByTimeAsync(1499);
    expect(tipOf(chip())).toBe(t('lineCopied'));
    await vi.advanceTimersByTimeAsync(1);
    expect(tipOf(chip())).toBe(LONG);
  });

  it('keeps a short address whole', () => {
    renderApp(<EmailChip email={SHORT} />, { state: appState() });
    expect(chip().textContent).toBe(SHORT);
  });

  it('wears the class, is spoken as the words, and takes the place in the Tab order it is given', () => {
    renderApp(
      <EmailChip email={SHORT} className="browse__hit-email" label={SPOKEN} tabIndex={-1} />,
      { state: appState() },
    );

    expect(chip()).toHaveClass('browse__hit-email');
    expect(chip()).toHaveAccessibleName(SPOKEN);
    expect(chip().textContent).toBe(SHORT);
    expect(chip()).toHaveAttribute('tabindex', '-1');
  });

  it('shows an address as text, never as markup', () => {
    renderApp(<EmailChip email={MARKUP} />, { state: appState() });
    expect(chip().querySelector('b')).toBeNull();
  });

  it('says nothing is copied when neither way of copying works', async () => {
    renderApp(<EmailChip email={LONG} />, { state: appState() });

    withClipboard(async () => {
      throw new Error('refused');
    });

    document.execCommand = vi.fn(() => false);
    fireEvent.click(chip());
    await vi.advanceTimersByTimeAsync(0);
    expect(tipOf(chip())).toBe(LONG);
    delete (document as { execCommand?: unknown }).execCommand;
  });

  it('a copy that finishes after the chip has gone changes nothing', async () => {
    let finish: () => void = () => {};
    const view = renderApp(<EmailChip email={LONG} />, { state: appState() });

    withClipboard(() => new Promise<void>((resolve) => {
      finish = resolve;
    }));

    fireEvent.click(chip());
    view.unmount();
    finish();
    await vi.advanceTimersByTimeAsync(2000);
    expect(vi.getTimerCount()).toBe(0);
  });
});
