import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Dialog from '@components/dialog';
import { FindProvider, useFind } from '@contexts/find';
import useLetterKeys from '@hooks/use-letter-keys';
import FindBar from '@pages/review/components/find-bar';
import Transcript from '@pages/review/components/transcript';
import { appState } from '../support/app-state';
import { findElement, getElement } from '../support/elements';
import { ok } from '../support/fake-http';
import { findProbeReading } from '../support/probe-reading';
import { dropInsertText, fakeInsertText } from '../support/insert-text';
import mountReview from '../support/mount-review';
import renderApp from '../support/render-app';
import { press } from '../support/review-probe';

const FATHER = 'Petro';
const YAT = 'ѣ';
const CAPITAL_YAT = 'Ѣ';
const DIALOG_TITLE = 'Probe';

const LetterKeys = () => {
  useLetterKeys();

  return null;
};

const OpenFind = () => <button className="probe__find" type="button" onClick={useFind().open}>find</button>;

const mount = async () => {
  const mounted = await mountReview(
    <>
      <LetterKeys />
      <FindProvider>
        <OpenFind />
        <FindBar />
        <Transcript />
      </FindProvider>
    </>,
    { routes: { 'PUT /api/books/a': ok({ version: 'v2' }) } },
  );

  fireEvent.click(getElement('.part[data-part="p1"] .part__head'));

  return mounted;
};

const father = () => getElement('.value[data-record="0"][data-key="fields.father"]');

const select = (element: HTMLElement, start: number, end: number) => {
  const text = element.firstChild!;
  element.focus();
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(range);
};

const chord = (init: KeyboardEventInit = {}) => fireEvent.keyDown(
  document.activeElement ?? document.body,
  {
    code: 'KeyQ', key: 'q', ctrlKey: true, altKey: true, ...init,
  },
);

const puts = (http: { calls: readonly { method: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.method === 'PUT').map((call) => (call.body as { value: string }).value)
);

let typed: ReturnType<typeof fakeInsertText>;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  typed = fakeInsertText();
});

afterEach(() => {
  dropInsertText();
});

describe('useLetterKeys()', () => {
  it('Ctrl+Alt+Q types ѣ at the caret in a value, and the value is saved as typed text is', async () => {
    const { http } = await mount();
    select(father(), FATHER.length, FATHER.length);
    expect(chord()).toBe(false);
    expect(father().textContent).toBe(`${FATHER}${YAT}`);
    act(() => father().blur());
    await findProbeReading('version', 'v2');
    expect(puts(http)).toEqual([`${FATHER}${YAT}`]);
  });

  it('with Shift as well it types the capital, in place of the selected text', async () => {
    await mount();
    select(father(), 0, 1);
    chord({ shiftKey: true, key: 'Q' });
    expect(father().textContent).toBe(`${CAPITAL_YAT}${FATHER.slice(1)}`);
  });

  it('types into the find field too, as into any field', async () => {
    await mount();
    fireEvent.click(getElement('.probe__find'));
    const field = getElement<HTMLInputElement>('.find__field');
    await waitFor(() => expect(field).toHaveFocus());
    chord({ code: 'KeyT', key: 't' });
    expect(field.value).toBe('ѳ');
  });

  it('types into a field of a dialog, whose keys are its own', async () => {
    renderApp(
      <>
        <LetterKeys />
        <Dialog title={DIALOG_TITLE} onCancel={vi.fn()}>
          <input className="probe__field" type="search" />
        </Dialog>
      </>,
      { state: appState() },
    );

    const field = await findElement<HTMLInputElement>('.probe__field');
    field.focus();
    expect(chord()).toBe(false);
    expect(field.value).toBe(YAT);
  });

  it('with no field focused the keys do nothing', async () => {
    await mount();
    expect(chord()).toBe(true);
    expect(typed).not.toHaveBeenCalled();
  });

  it('AltGr, a composition and Cmd held are not the keys of the letters', async () => {
    await mount();
    select(father(), 0, 0);
    expect(chord({ modifierAltGraph: true })).toBe(true);
    expect(chord({ isComposing: true })).toBe(true);
    expect(chord({ keyCode: 229 })).toBe(true);
    expect(chord({ metaKey: true })).toBe(true);
    expect(chord({ altKey: false })).toBe(true);
    expect(chord({ code: 'Digit1', key: '1' })).toBe(true);
    expect(typed).not.toHaveBeenCalled();
    expect(father().textContent).toBe(FATHER);
  });

  it('a value held while the transcript is locked takes no letter', async () => {
    const { http } = await mount();
    press('lock');
    await waitFor(() => expect(father()).toHaveAttribute('aria-readonly', 'true'));
    select(father(), 0, 0);
    chord();
    expect(typed).not.toHaveBeenCalled();
    expect(father().textContent).toBe(FATHER);
    expect(puts(http)).toEqual([]);
  });
});
