import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { DetailsProvider } from '@contexts/details';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { LettersProvider } from '@contexts/letters';
import { COPIED_FOR } from '@contexts/letters/use-letters-value';
import { SyncProvider } from '@contexts/sync';
import ModKey from '@platform/mod-key';
import Panel from '@pages/review/components/panel';
import Transcript from '@pages/review/components/transcript';
import { CARET_LEAD, LETTERS_GAP } from '@pages/review/models/letters-place';
import {
  allElements, getElement, queryElement,
} from '../../../../support/elements';
import { ok } from '../../../../support/fake-http';
import { dropInsertText, fakeInsertText } from '../../../../support/insert-text';
import mountReview from '../../../../support/mount-review';
import { findProbeReading, probeReading } from '../../../../support/probe-reading';
import tipOf from '../../../../support/tips';
import { t } from '../../../../support/words';

const FATHER = 'Petro';
const YAT = 'ѣ';
const CAPITAL_YAT = 'Ѣ';
const FITA = 'ѳ';
const OMEGA_TITLO = 'ѿ';

const CARET = {
  left: 300, top: 100, bottom: 118, height: 18,
};

const BUTTON = {
  left: 1362, right: 1390, top: 48, bottom: 76,
};

const WINDOW = { width: 1440, height: 900 };

const button = () => getElement('.panel__button--letters');

const mount = async () => {
  const mounted = await mountReview(
    <SyncProvider>
      <DetailsProvider>
        <IssuesProvider>
          <FindProvider>
            <LettersProvider>
              <Panel />
              <Transcript />
            </LettersProvider>
          </FindProvider>
        </IssuesProvider>
      </DetailsProvider>
    </SyncProvider>,
    { routes: { 'PUT /api/books/a': ok({ version: 'v2' }) } },
  );

  fireEvent.click(getElement('.part[data-part="p1"] .part__head'));
  vi.spyOn(button(), 'getBoundingClientRect').mockReturnValue({ ...BUTTON } as DOMRect);

  return mounted;
};

const table = () => getElement('.letters');
const father = () => getElement('.value[data-record="0"][data-key="fields.father"]');
const keyOf = (code: string) => getElement(`.letters__key[data-code="${code}"]`);
const shown = () => allElements('.letters__letter').map((letter) => letter.textContent).join('');

const select = (element: HTMLElement, start: number, end: number) => {
  const text = element.firstChild!;
  element.focus();
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(range);
};

const key = (init: KeyboardEventInit) => fireEvent.keyDown(document.activeElement!, init);

const puts = (http: { calls: readonly { method: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.method === 'PUT').map((call) => (call.body as { value: string }).value)
);

// WHY: user-event puts a clipboard of its own in as a test starts: this one goes in after it.
const withClipboard = (writeText: (text: string) => Promise<void>) => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
};

const open = async (user: { click(element: Element): Promise<void> }) => {
  await user.click(button());
  await waitFor(() => expect(keyOf('KeyQ')).toHaveFocus());
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  fakeInsertText();
  Reflect.set(Range.prototype, 'getBoundingClientRect', () => ({ ...CARET }));
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(WINDOW.width);
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(WINDOW.height);
});

afterEach(() => {
  dropInsertText();
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
});

describe('<LetterTable>', () => {
  describe('opening', () => {
    it('the Ѣ button, named with its keys, opens the table at the caret of a value, the focus on its first key', async () => {
      const { user } = await mount();
      expect(tipOf(button())).toBe(t('lettersOpen', { keys: ModKey.label('L') }));
      expect(button()).toHaveAttribute('aria-expanded', 'false');
      select(father(), 2, 2);
      await open(user);
      expect(button()).toHaveAttribute('aria-expanded', 'true');
      expect(table()).toHaveAccessibleName(t('lettersEarlyCyrillic'));
      expect(table().style.left).toBe(`${CARET.left - CARET_LEAD}px`);
      expect(table().style.top).toBe(`${CARET.bottom + LETTERS_GAP}px`);
      expect(getElement('.letters__foot').textContent).toContain(t('lettersTypes'));
    });

    it('with the caret in no field it opens under the button, on its right edge, and a key copies its letter', async () => {
      const { user } = await mount();
      await open(user);
      expect(table().style.left).toBe(`${BUTTON.right}px`);
      expect(table().style.top).toBe(`${BUTTON.bottom + LETTERS_GAP}px`);
      expect(getElement('.letters__foot').textContent).toContain(t('lettersCopies'));
    });

    it('opening it saves nothing of the value it was opened from', async () => {
      const { http, user } = await mount();
      select(father(), 0, 0);
      fireEvent.input(father());
      await open(user);
      await waitFor(() => expect(keyOf('KeyQ')).toHaveFocus());
      expect(puts(http)).toEqual([]);
    });
  });

  describe('a pick', () => {
    it('a plain key types its letter at the caret the table was opened at, and closes it', async () => {
      const { user } = await mount();
      select(father(), FATHER.length, FATHER.length);
      await open(user);
      expect(key({ code: 'KeyQ', key: 'q' })).toBe(false);
      expect(queryElement('.letters')).toBeNull();
      expect(father()).toHaveFocus();
      expect(father().textContent).toBe(`${FATHER}${YAT}`);
      expect(button()).toHaveAttribute('aria-expanded', 'false');
    });

    it('a click types the letter in place of the selected text, and the value is saved when left', async () => {
      const { http, user } = await mount();
      select(father(), 0, FATHER.length);
      await open(user);
      await user.click(keyOf('KeyT'));
      expect(father().textContent).toBe(FITA);
      act(() => father().blur());
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual([FITA]);
    });

    it('the arrows go from key to key as on a keyboard, and Enter picks the key reached', async () => {
      const { user } = await mount();
      select(father(), 0, 0);
      await open(user);
      key({ key: 'ArrowRight', code: 'ArrowRight' });
      expect(keyOf('KeyW')).toHaveFocus();
      key({ key: 'ArrowDown', code: 'ArrowDown' });
      expect(keyOf('KeyS')).toHaveFocus();
      key({ key: 'Enter', code: 'Enter' });
      expect(father().textContent).toBe(`${OMEGA_TITLO}${FATHER}`);
    });

    it('Shift held shows the capitals and lights its key, and a key with Shift types its capital', async () => {
      const { user } = await mount();
      select(father(), 0, 0);
      await open(user);
      key({ key: 'Shift', code: 'ShiftLeft', shiftKey: true });
      expect(shown().startsWith(CAPITAL_YAT)).toBe(true);
      expect(getElement('.letters__kbd--held')).toBeInTheDocument();
      fireEvent.keyUp(document.activeElement!, { key: 'Shift', code: 'ShiftLeft' });
      expect(shown().startsWith(YAT)).toBe(true);
      expect(queryElement('.letters__kbd--held')).toBeNull();
      key({ code: 'KeyQ', key: 'Q', shiftKey: true });
      expect(father().textContent).toBe(`${CAPITAL_YAT}${FATHER}`);
    });

    it('Shift+Enter and a Shift+click give the capital too', async () => {
      const { user } = await mount();
      select(father(), 0, 0);
      await open(user);
      key({ key: 'Enter', code: 'Enter', shiftKey: true });
      expect(father().textContent).toBe(`${CAPITAL_YAT}${FATHER}`);
      await open(user);
      fireEvent.click(keyOf('KeyQ'), { shiftKey: true });
      expect(father().textContent).toBe(`${CAPITAL_YAT}${CAPITAL_YAT}${FATHER}`);
    });

    it('a key held with Ctrl, Alt or Cmd picks nothing', async () => {
      const { user } = await mount();
      select(father(), 0, 0);
      await open(user);
      key({ code: 'KeyQ', key: 'q', altKey: true });
      key({ code: 'KeyQ', key: 'q', metaKey: true });
      expect(table()).toBeInTheDocument();
      expect(father().textContent).toBe(FATHER);
    });
  });

  describe('closing with no pick', () => {
    it('Escape gives the focus and the selection back, typing nothing', async () => {
      const { http, user } = await mount();
      select(father(), 1, 3);
      await open(user);
      key({ key: 'Escape', code: 'Escape' });
      await waitFor(() => expect(queryElement('.letters')).toBeNull());
      expect(father()).toHaveFocus();
      expect(document.getSelection()?.toString()).toBe(FATHER.slice(1, 3));
      expect(father().textContent).toBe(FATHER);
      expect(puts(http)).toEqual([]);
    });

    it('a press outside gives them back as well', async () => {
      const { user } = await mount();
      select(father(), 1, 3);
      await open(user);
      expect(fireEvent.mouseDown(getElement('.transcript'))).toBe(false);
      await waitFor(() => expect(queryElement('.letters')).toBeNull());
      expect(father()).toHaveFocus();
      expect(document.getSelection()?.toString()).toBe(FATHER.slice(1, 3));
    });

    it('Ctrl+L, the keys that opened it, closes it', async () => {
      const { user } = await mount();
      select(father(), 1, 3);
      await open(user);
      expect(key({ code: 'KeyL', key: 'l', ctrlKey: true })).toBe(false);
      await waitFor(() => expect(queryElement('.letters')).toBeNull());
      expect(father()).toHaveFocus();
    });

    it('the button closes it, and with no caret to go back to, keeps the focus', async () => {
      const { user } = await mount();
      await open(user);
      await user.click(button());
      await waitFor(() => expect(queryElement('.letters')).toBeNull());
      expect(button()).toHaveFocus();
    });
  });

  describe('a pick with no caret', () => {
    it('copies the letter, and a note under the button says so for a moment, in place of its tip', async () => {
      const writeText = vi.fn(async () => {});
      const { user } = await mount();
      withClipboard(writeText);
      await open(user);
      vi.useFakeTimers({ shouldAdvanceTime: true });
      key({ code: 'KeyQ', key: 'q' });
      const note = await waitFor(() => getElement('.letter-copied'));
      expect(writeText).toHaveBeenCalledWith(YAT);
      expect(note.textContent).toBe(t('lettersCopied', { letter: YAT, keys: ModKey.caps('V').join('') }));
      expect(note.closest('[role="status"]')).toBe(getElement('.panel__status'));
      expect(button()).toHaveFocus();
      expect(button()).not.toHaveAttribute('data-tip');
      expect(button()).toHaveAccessibleName(t('lettersOpen', { keys: ModKey.label('L') }));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(COPIED_FOR);
      });

      expect(queryElement('.letter-copied')).toBeNull();
      expect(tipOf(button())).toBe(t('lettersOpen', { keys: ModKey.label('L') }));
      vi.useRealTimers();
    });

    it('a letter that cannot be copied is said so', async () => {
      const { user } = await mount();

      withClipboard(async () => {
        throw new Error('refused');
      });

      await open(user);
      key({ code: 'KeyQ', key: 'q' });
      await findProbeReading('notice', `${t('lettersCopyFailed', { letter: YAT })} (error)`);
      expect(queryElement('.letter-copied')).toBeNull();
      expect(probeReading('notice')).not.toBe('-');
    });
  });
});
