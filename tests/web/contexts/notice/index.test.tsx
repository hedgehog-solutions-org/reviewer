import {
  act, fireEvent, render, screen,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { NoticeProvider, useNotice } from '@contexts/notice';

const Probe = () => {
  const { notice, show, hide } = useNotice();

  return (
    <div>
      <p>{`notice: ${notice?.message ?? '-'}`}</p>
      <p>{`error: ${notice?.isError ? 'yes' : 'no'}`}</p>
      <button type="button" onClick={() => show('Saved.')}>saved</button>
      <button type="button" onClick={() => show('Not saved.', true)}>failed</button>
      <button type="button" onClick={() => hide()}>hide</button>
    </div>
  );
};

const mount = () => render(<NoticeProvider><Probe /></NoticeProvider>);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const wait = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

describe('the notice', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('there is no notice until one is shown', () => {
    mount();
    expect(screen.getByText('notice: -')).toBeInTheDocument();
  });

  it('a notice says its message, and is not an error unless said so', () => {
    mount();
    click('saved');
    expect(screen.getByText('notice: Saved.')).toBeInTheDocument();
    expect(screen.getByText('error: no')).toBeInTheDocument();
  });

  it('an error notice says it is an error', () => {
    mount();
    click('failed');
    expect(screen.getByText('error: yes')).toBeInTheDocument();
  });

  it('a notice is gone after six seconds', async () => {
    mount();
    click('saved');
    await wait(5999);
    expect(screen.getByText('notice: Saved.')).toBeInTheDocument();
    await wait(1);
    expect(screen.getByText('notice: -')).toBeInTheDocument();
  });

  it('an error notice is gone after the same six seconds', async () => {
    mount();
    click('failed');
    await wait(6000);
    expect(screen.getByText('notice: -')).toBeInTheDocument();
  });

  it('a new notice takes the place of the last one and has its own six seconds', async () => {
    mount();
    click('saved');
    await wait(4000);
    click('failed');
    expect(screen.getByText('notice: Not saved.')).toBeInTheDocument();
    await wait(5999);
    expect(screen.getByText('notice: Not saved.')).toBeInTheDocument();
    await wait(1);
    expect(screen.getByText('notice: -')).toBeInTheDocument();
  });

  it('hiding takes the notice away at once', () => {
    mount();
    click('saved');
    click('hide');
    expect(screen.getByText('notice: -')).toBeInTheDocument();
  });
});
