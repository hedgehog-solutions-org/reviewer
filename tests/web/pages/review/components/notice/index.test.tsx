import {
  act, fireEvent, render, screen,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { NoticeProvider, useNotice } from '@contexts/notice';
import Notice from '@pages/review/components/notice';

const Shows = () => {
  const { show, hide } = useNotice();

  return (
    <div>
      <button type="button" onClick={() => show('Saved.')}>saved</button>
      <button type="button" onClick={() => show('Not saved.', true)}>failed</button>
      <button type="button" onClick={() => hide()}>hide</button>
    </div>
  );
};

const mount = () => render(
  <NoticeProvider>
    <Notice />
    <Shows />
  </NoticeProvider>,
);

const banner = (container: Element) => container.querySelector('.banner')!;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('the notice banner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(31);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is closed while there is nothing to say', () => {
    const { container } = mount();
    expect(banner(container)).not.toHaveClass('banner--shown');
  });

  it('opens across the top of the transcript, as tall as its text', () => {
    const { container } = mount();
    click('saved');
    expect(banner(container)).toHaveClass('banner--shown');
    expect(banner(container)).not.toHaveClass('banner--error');
    expect(banner(container)).toHaveTextContent('Saved.');
    expect(banner(container)).toHaveStyle({ height: '31px' });
  });

  it('an error is shown as an error', () => {
    const { container } = mount();
    click('failed');
    expect(banner(container)).toHaveClass('banner--error');
  });

  it('closes after six seconds, keeping its words and colour while it fades', async () => {
    const { container } = mount();
    click('failed');

    await act(() => {
      vi.advanceTimersByTime(6000);
    });

    expect(banner(container)).not.toHaveClass('banner--shown');
    expect(banner(container)).toHaveClass('banner--error');
    expect(banner(container)).toHaveTextContent('Not saved.');
    expect((banner(container) as HTMLElement).style.height).toBe('');
  });

  it('a notice after an error is no longer shown as an error', () => {
    const { container } = mount();
    click('failed');
    click('saved');
    expect(banner(container)).not.toHaveClass('banner--error');
  });
});
