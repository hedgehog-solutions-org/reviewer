import { act, fireEvent, render } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { NoticeProvider, useNotice } from '@contexts/notice';
import Notice from '@pages/review/components/notice';
import { getElement } from '../../../../support/elements';

const SAVED = 'Saved.';
const FAILED = 'Not saved.';

const Shows = () => {
  const { show, hide } = useNotice();

  return (
    <div>
      <button type="button" className="probe__saved" onClick={() => show(SAVED)}>saved</button>
      <button type="button" className="probe__failed" onClick={() => show(FAILED, true)}>failed</button>
      <button type="button" className="probe__hide" onClick={() => hide()}>hide</button>
    </div>
  );
};

const mount = () => render(
  <NoticeProvider>
    <Notice />
    <Shows />
  </NoticeProvider>,
);

const banner = () => getElement('.banner');
const click = (selector: string) => fireEvent.click(getElement(selector));

describe('<Notice>', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(31);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is closed while there is nothing to say, then opens across the top of the transcript, as tall as its text', () => {
    mount();
    expect(banner()).not.toHaveClass('banner--shown');
    click('.probe__saved');
    expect(banner()).toHaveClass('banner--shown');
    expect(banner()).not.toHaveClass('banner--error');
    expect(banner()).toHaveTextContent(SAVED);
    expect(banner()).toHaveStyle({ height: '31px' });
  });

  it('an error is shown as an error, and a notice after it is no longer shown as one', () => {
    mount();
    click('.probe__failed');
    expect(banner()).toHaveClass('banner--error');
    click('.probe__saved');
    expect(banner()).not.toHaveClass('banner--error');
  });

  it('closes after six seconds, keeping its words and colour while it fades', async () => {
    mount();
    click('.probe__failed');

    await act(() => {
      vi.advanceTimersByTime(6000);
    });

    expect(banner()).not.toHaveClass('banner--shown');
    expect(banner()).toHaveClass('banner--error');
    expect(banner()).toHaveTextContent(FAILED);
    expect(banner().style.height).toBe('');
  });
});
