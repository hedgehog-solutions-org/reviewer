import { act, fireEvent, render } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { NoticeProvider, useNotice } from '@contexts/notice';
import { getElement } from '../../support/elements';

const SAVED = 'Saved.';
const NOT_SAVED = 'Not saved.';
const NONE = '-';
const SIX_SECONDS = 6000;

const Probe = () => {
  const { notice, show, hide } = useNotice();

  return (
    <div>
      <p className="probe__notice" data-error={notice?.isError ? 'yes' : 'no'}>{notice?.message ?? NONE}</p>
      <button type="button" className="probe__saved" onClick={() => show(SAVED)}>saved</button>
      <button type="button" className="probe__failed" onClick={() => show(NOT_SAVED, true)}>failed</button>
      <button type="button" className="probe__hide" onClick={() => hide()}>hide</button>
    </div>
  );
};

const mount = () => render(<NoticeProvider><Probe /></NoticeProvider>);
const click = (name: string) => fireEvent.click(getElement(`.probe__${name}`));
const noticeText = () => getElement('.probe__notice').textContent;
const isError = () => getElement('.probe__notice').getAttribute('data-error');

const wait = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

describe('<NoticeProvider>', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('there is no notice until one is shown', () => {
    mount();
    expect(noticeText()).toBe(NONE);
  });

  it('a notice says its message, and is not an error unless said so', () => {
    mount();
    click('saved');
    expect(noticeText()).toBe(SAVED);
    expect(isError()).toBe('no');
  });

  it('an error notice says it is an error', () => {
    mount();
    click('failed');
    expect(isError()).toBe('yes');
  });

  it('a notice is gone after six seconds', async () => {
    mount();
    click('saved');
    await wait(SIX_SECONDS - 1);
    expect(noticeText()).toBe(SAVED);
    await wait(1);
    expect(noticeText()).toBe(NONE);
  });

  it('an error notice is gone after the same six seconds', async () => {
    mount();
    click('failed');
    await wait(SIX_SECONDS);
    expect(noticeText()).toBe(NONE);
  });

  it('a new notice takes the place of the last one and has its own six seconds', async () => {
    mount();
    click('saved');
    await wait(4000);
    click('failed');
    expect(noticeText()).toBe(NOT_SAVED);
    await wait(SIX_SECONDS - 1);
    expect(noticeText()).toBe(NOT_SAVED);
    await wait(1);
    expect(noticeText()).toBe(NONE);
  });

  it('hiding takes the notice away at once', () => {
    mount();
    click('saved');
    click('hide');
    expect(noticeText()).toBe(NONE);
  });
});
