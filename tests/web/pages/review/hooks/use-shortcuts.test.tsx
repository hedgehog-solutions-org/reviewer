import { act, fireEvent, waitFor } from '@testing-library/preact';
import { render as draw } from 'preact';
import { useRef } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { LettersProvider } from '@contexts/letters';
import { SyncProvider, useSync } from '@contexts/sync';
import type { Book } from '@typings/book';
import { ChangeState } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import FindBar from '@pages/review/components/find-bar';
import LettersButton from '@pages/review/components/panel/letters-button';
import Scan from '@pages/review/components/scan';
import Transcript from '@pages/review/components/transcript';
import {
  fit, transformOf, zoomAt,
} from '@pages/review/models/scan-view';
import type { ScanCommands } from '@pages/review/types/scan-commands';
import useSelectionSlot from '@pages/review/hooks/use-selection-slot';
import useShortcuts from '@pages/review/hooks/use-shortcuts';
import { LOCAL, linked } from '../../../support/sync-views';
import { getElement, queryElement } from '../../../support/elements';
import { findProbeReading, probeReading } from '../../../support/probe-reading';
import { t } from '../../../support/words';
import rangeRects from '../../../support/range-rects';
import { press } from '../../../support/review-probe';
import { registers } from '../../../support/registers';
import mountReview from '../../../support/mount-review';
import { type Route, ok } from '../../../support/fake-http';
import deferred from '../../../support/deferred';
import { dropInsertText, fakeInsertText } from '../../../support/insert-text';
import flush from '../../../support/flush';

const SURNAME = 'Petrenko';
const TYPED = 'Kovalenko';

const PANE = {
  left: 0, top: 0, width: 800, height: 400,
};

const FIT = fit({ width: 400, height: 200 }, PANE);

const Keys = ({ scanRef }: { scanRef: { current: ScanCommands | null } }) => {
  useShortcuts(scanRef);
  useSelectionSlot();

  return null;
};

const PushAsked = () => <p className="probe__push-asked">{String(useSync().requestPush)}</p>;

const pushAsked = () => getElement('.probe__push-asked').textContent;

const Page = () => {
  const paneRef = useRef<HTMLDivElement>(null);
  const commandsRef = useRef<ScanCommands>(null);

  return (
    <SyncProvider>
      <IssuesProvider>
        <FindProvider>
          <LettersProvider>
            <Scan paneRef={paneRef} share={0.5} commandsRef={commandsRef} />
            <LettersButton />
            <FindBar />
            <Transcript />
            <Keys scanRef={commandsRef} />
            <PushAsked />
          </LettersProvider>
        </FindProvider>
      </IssuesProvider>
    </SyncProvider>
  );
};

const book = (): Book => {
  const base = registers();
  const [first, ...rest] = base.parts;
  const [r1, r2, ...others] = first!.records;
  const twoMarks = { ...r2!, fields: { ...r2!.fields, father: '[unreadable] __Koval__' } };
  const records = [{ ...r1!, scans: ['r1.jpg', 'r1b.jpg'] }, twoMarks, ...others];

  return { ...base, parts: [{ ...first!, records }, ...rest] };
};

const mount = async (routes: Readonly<Record<string, Route>> = {}) => {
  const mounted = await mountReview(<Page />, {
    book: book(), routes: { 'PUT /api/books/a': ok({ version: 'v2' }), ...routes },
  });

  const image = getElement<HTMLImageElement>('.scan__image');

  return { ...mounted, image };
};

const key = (init: KeyboardEventInit) => (
  fireEvent.keyDown(document.activeElement ?? document.body, init)
);

const value = (record: number, name = 'fields.name') => (
  getElement(`.value[data-record="${record}"][data-key="${name}"]`)
);

const loaded = (image: HTMLImageElement) => {
  Object.defineProperty(image, 'naturalWidth', { value: 400, configurable: true });
  Object.defineProperty(image, 'naturalHeight', { value: 200, configurable: true });
  fireEvent.load(image);
};

const select = (element: HTMLElement, start: number, end: number) => {
  const text = element.firstChild!;
  element.focus();
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent(document, new Event('selectionchange'));
};

const puts = (http: { calls: readonly { method: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.method === 'PUT').map((call) => (call.body as { value: string }).value)
);

const landed = () => waitFor(() => {
  expect(queryElement('.mark--current')).not.toBeNull();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    ...PANE, right: 800, bottom: 400, x: 0, y: 0, toJSON: () => ({}),
  });
});

afterEach(() => vi.restoreAllMocks());

describe('useShortcuts()', () => {
  describe('issues', () => {
    it('Alt+↓ goes to the next issue: its record selected, the caret at the end of its mark', async () => {
      await mount();
      expect(key({ code: 'ArrowDown', altKey: true })).toBe(false);
      await landed();
      const mark = getElement('.mark', value(0));
      expect(document.activeElement).toBe(value(0));
      expect(mark).toHaveClass('mark--current');
      expect(mark.contains(document.getSelection()?.focusNode ?? null)).toBe(true);
      expect(mark.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    });

    it('F7 goes to the next issue and Shift+F7 to the previous one', async () => {
      await mount();
      key({ key: 'F7', code: 'F7' });
      await landed();
      key({ key: 'F7', code: 'F7' });
      await findProbeReading('record', 'r2');
      key({ key: 'F7', code: 'F7', shiftKey: true });
      await findProbeReading('record', 'r1');
      await waitFor(() => expect(queryElement('.mark', value(0))).toHaveClass('mark--current'));
    });

    it('Alt+↑ goes to the previous issue, the whole [unreadable] selected to be typed over', async () => {
      await mount();
      key({ code: 'ArrowUp', altKey: true });
      await findProbeReading('record', 'r3');
      expect(document.getSelection()?.toString()).toBe('[unreadable]');
      expect(document.activeElement).toBe(value(2));
    });

    it('Ctrl+D dismisses the current mark and keeps the caret in the value', async () => {
      const { http } = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed();
      expect(key({ code: 'KeyD', key: 'd', ctrlKey: true })).toBe(false);
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual(['Ivan Petrenko']);
      expect(queryElement('.mark', value(0))).toBeNull();
      expect(document.activeElement).toBe(value(0));
    });

    it('Ctrl+D does nothing to a mark the caret is not in', async () => {
      const { http } = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed();
      key({ code: 'ArrowDown', altKey: true });
      await findProbeReading('record', 'r2');
      key({ code: 'ArrowDown', altKey: true });
      const father = value(1, 'fields.father');
      await waitFor(() => expect(getElement('.mark--unreadable', father)).toHaveClass('mark--current'));
      const typedOver = getElement('.mark--unreadable', father);
      typedOver.textContent = 'Ivan';
      fireEvent.input(father);
      const caret = document.createRange();
      caret.setStart(typedOver.firstChild!, 4);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(caret);
      fireEvent(document, new Event('selectionchange'));
      key({ code: 'KeyD', ctrlKey: true });
      await flush();
      expect(puts(http)).toEqual([]);
      expect(queryElement('.mark--current', father)).toBeNull();
    });

    it('a held Ctrl+D dismisses one mark, not issue after issue', async () => {
      const { http } = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed();
      expect(key({ code: 'KeyD', ctrlKey: true, repeat: true })).toBe(false);
      await flush();
      expect(puts(http)).toEqual([]);
    });
  });

  describe('marking', () => {
    const selectFather = async () => {
      const mounted = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed();
      select(value(0, 'fields.father'), 0, 5);

      return mounted;
    };

    it('Ctrl+U marks the selected text uncertain', async () => {
      const { http } = await selectFather();
      expect(key({ code: 'KeyU', key: 'u', ctrlKey: true })).toBe(false);
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual(['__Petro__']);
    });

    it('Ctrl+G marks the selected text a guess', async () => {
      const { http } = await selectFather();
      key({ code: 'KeyG', key: 'g', ctrlKey: true });
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual(['~~Petro~~']);
    });

    it('Ctrl+R puts [unreadable] in place of the selected text', async () => {
      const { http } = await selectFather();
      key({ code: 'KeyR', key: 'r', ctrlKey: true });
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual(['[unreadable]']);
    });

    it('Ctrl+U wraps exactly the selected word after a double space on the page', async () => {
      const { http } = await selectFather();
      const father = value(0, 'fields.father');
      father.replaceChildren(`Ivan  ${SURNAME}`);
      fireEvent.input(father);
      select(father, 6, 14);
      key({ code: 'KeyU', ctrlKey: true });
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual([`Ivan __${SURNAME}__`]);
      expect(getElement('.mark', father).textContent).toBe(SURNAME);
    });

    it('Ctrl+R puts [unreadable] exactly in place of the word after a double space', async () => {
      const { http } = await selectFather();
      const father = value(0, 'fields.father');
      father.replaceChildren('Ivan  Petrenko');
      fireEvent.input(father);
      select(father, 6, 14);
      key({ code: 'KeyR', ctrlKey: true });
      await findProbeReading('version', 'v2');
      expect(puts(http)).toEqual(['Ivan [unreadable]']);
    });

    it('Ctrl+Shift+U is not the marking shortcut', async () => {
      const { http } = await selectFather();

      expect(key({
        code: 'KeyU', key: 'U', ctrlKey: true, shiftKey: true,
      })).toBe(true);

      await flush();
      expect(puts(http)).toEqual([]);
    });
  });

  describe('the scan', () => {
    it('Ctrl+→ and Ctrl+← step through the record’s scans, a held key repeating', async () => {
      const { image } = await mount();
      expect(key({ code: 'ArrowRight', ctrlKey: true })).toBe(false);
      expect(image).toHaveAttribute('src', '/scans/a/r1b.jpg');
      key({ code: 'ArrowLeft', ctrlKey: true, repeat: true });
      expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
    });

    it('a pane with keys of its own (the discussion) gets them, not the review', async () => {
      const { image } = await mount();
      const pane = document.createElement('section');
      pane.setAttribute('data-own-keys', '');
      const area = document.createElement('textarea');
      pane.append(area);
      document.body.append(pane);
      expect(fireEvent.keyDown(area, { code: 'ArrowRight', ctrlKey: true })).toBe(true);
      expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
      pane.remove();
    });

    it('Ctrl+Shift+← is left to the browser', async () => {
      await mount();
      expect(key({ code: 'ArrowLeft', ctrlKey: true, shiftKey: true })).toBe(true);
    });

    it('Ctrl++ and Ctrl+- zoom about the middle of the pane, and Ctrl+0 fits the scan again', async () => {
      const { image } = await mount();
      loaded(image);
      expect(key({ key: '=', code: 'Equal', ctrlKey: true })).toBe(false);
      const zoomed = zoomAt(FIT, { x: 400, y: 200 }, 1.25);
      expect(image.style.transform).toBe(transformOf(zoomed));
      key({ key: '-', code: 'Minus', ctrlKey: true });
      expect(image.style.transform).toBe(transformOf(zoomAt(zoomed, { x: 400, y: 200 }, 0.8)));
      key({ key: '0', code: 'Digit0', ctrlKey: true });
      expect(image.style.transform).toBe(transformOf(FIT));
    });

    it('zooming goes by the character, wherever a layout puts it', async () => {
      const { image } = await mount();
      loaded(image);
      key({ key: '+', code: 'BracketRight', ctrlKey: true });
      expect(image.style.transform).toBe(transformOf(zoomAt(FIT, { x: 400, y: 200 }, 1.25)));
    });

    it('Alt+2 shows the record’s second scan', async () => {
      const { image } = await mount();
      expect(key({ code: 'Digit2', altKey: true })).toBe(false);
      expect(image).toHaveAttribute('src', '/scans/a/r1b.jpg');
    });

    it('Alt with a number the record has no scan for is left to the browser', async () => {
      await mount();
      expect(key({ code: 'Digit5', altKey: true })).toBe(true);
    });
  });

  describe('the repository', () => {
    const SENDABLE = linked({
      canPush: true,
      changes: [{
        kind: 'edit', record: 'r1', state: ChangeState.Local, key: 'record:r1',
      }],
    });

    const waiting = (ids: readonly string[]): SyncView => linked({
      review: {
        records: Object.fromEntries(ids.map((id) => [id, { state: 'waiting', author: 'Ivan', own: false }])),
        parts: {},
        description: null,
      },
    });

    const viewed = async (view: SyncView, routes: Readonly<Record<string, Route>> = {}) => {
      const mounted = await mount({
        'GET /api/books/a/sync': ok(view), 'POST /api/books/a/sync/check': ok(view), ...routes,
      });

      await waitFor(() => expect(mounted.http.calls.some((call) => call.path === '/api/books/a/sync')).toBe(true));
      await flush();

      return mounted;
    };

    const pulls = (http: { calls: readonly { path: string }[] }) => (
      http.calls.filter((call) => call.path === '/api/books/a/pull').length
    );

    it('Ctrl+K asks for the push, as Push does', async () => {
      await viewed(SENDABLE);
      expect(key({ code: 'KeyK', key: 'k', ctrlKey: true })).toBe(false);
      await waitFor(() => expect(pushAsked()).toBe('1'));
    });

    it('Ctrl+K does nothing while there is nothing to send', async () => {
      await viewed(linked());
      key({ code: 'KeyK', ctrlKey: true });
      await flush();
      expect(pushAsked()).toBe('0');
    });

    it('Ctrl+P pulls, as Pull does', async () => {
      const { http } = await viewed(linked(), { 'POST /api/books/a/pull': ok(linked()) });
      expect(key({ code: 'KeyP', key: 'p', ctrlKey: true })).toBe(false);
      await waitFor(() => expect(pulls(http)).toBe(1));
    });

    it('Ctrl+P does nothing for a local book', async () => {
      const { http } = await viewed(LOCAL);
      key({ code: 'KeyP', ctrlKey: true });
      await flush();
      expect(pulls(http)).toBe(0);
    });

    it('Ctrl+P the moment the review page goes pulls nothing', async () => {
      const { http, container } = await viewed(linked(), { 'POST /api/books/a/pull': ok(linked()) });
      draw(null, container);

      document.body.dispatchEvent(new KeyboardEvent('keydown', {
        code: 'KeyP', key: 'p', ctrlKey: true, bubbles: true,
      }));

      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });

      expect(pulls(http)).toBe(0);
    });

    it('a held Ctrl+P pulls once', async () => {
      const { http } = await viewed(linked(), { 'POST /api/books/a/pull': ok(linked()) });
      key({ code: 'KeyP', ctrlKey: true, repeat: true });
      await flush();
      expect(pulls(http)).toBe(0);
    });

    it('Alt+N selects the next record not reviewed and brings it into view', async () => {
      await viewed(waiting(['r3']));
      expect(key({ code: 'KeyN', key: 'n', altKey: true })).toBe(false);
      await waitFor(() => expect(getElement('.record[data-record="2"]')).toHaveClass('record--selected'));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    });

    it('Alt+N after the last record not reviewed goes back to the first', async () => {
      await viewed(waiting(['r1', 'r3']));
      key({ code: 'KeyN', altKey: true });
      await waitFor(() => expect(getElement('.record[data-record="2"]')).toHaveClass('record--selected'));
      key({ code: 'KeyN', altKey: true });
      await waitFor(() => expect(getElement('.record[data-record="0"]')).toHaveClass('record--selected'));
    });

    it('Alt+N does nothing in a book opened before its own view arrives', async () => {
      const own = deferred<RawAnswer>();
      await viewed(waiting(['d2']), { 'GET /api/books/b/sync': () => own.promise });
      press('open b');
      await findProbeReading('book', 'b at 1');
      key({ code: 'KeyN', altKey: true });
      await flush();
      expect(probeReading('record')).toBe('d1');
      await act(async () => own.resolve(ok(waiting(['d2']))));
      await flush();
      key({ code: 'KeyN', altKey: true });
      await findProbeReading('record', 'd2');
    });

    it('Alt+N does nothing while the transcript is locked', async () => {
      await viewed(waiting(['r3']));
      press('lock');
      key({ code: 'KeyN', altKey: true });
      await flush();
      expect(probeReading('record')).toBe('r1');
    });
  });

  describe('find', () => {
    const field = () => getElement('.find__field');
    const counted = (at: number) => waitFor(() => expect(getElement('.find__count').textContent).toBe(t('findCount', { at, count: 2 })));

    let noRects: () => void;

    beforeEach(() => {
      noRects = rangeRects({ top: 0, bottom: 0 });
      document.getSelection()?.removeAllRanges();
    });

    afterEach(() => noRects());

    const found = async (text: string) => {
      const mounted = await mount();
      key({ code: 'KeyF', key: 'f', ctrlKey: true });
      fireEvent.input(field(), { target: { value: text } });
      await counted(1);
      // WHY: in the transcript the keys are the page's shortcuts; with words selected G could mark.
      select(value(0, 'fields.father'), 0, 5);

      return mounted;
    };

    it('Ctrl+F opens the find bar with the caret in it, in place of the browser’s own', async () => {
      await mount();
      expect(key({ code: 'KeyF', key: 'f', ctrlKey: true })).toBe(false);
      expect(field()).toHaveFocus();
    });

    it('Ctrl+Shift+F is left to the browser', async () => {
      await mount();

      expect(key({
        code: 'KeyF', key: 'F', ctrlKey: true, shiftKey: true,
      })).toBe(true);

      expect(queryElement('.find')).toBeNull();
    });

    it('while the find bar is shown, Ctrl+G goes to the next match and Ctrl+Shift+G to the previous one', async () => {
      const { http } = await found('petr');
      expect(key({ code: 'KeyG', key: 'g', ctrlKey: true })).toBe(false);
      await counted(2);

      key({
        code: 'KeyG', key: 'G', ctrlKey: true, shiftKey: true,
      });

      await counted(1);
      expect(puts(http)).toEqual([]);
    });

    it('a held Ctrl+G goes on from match to match', async () => {
      await found('petr');
      key({ code: 'KeyG', ctrlKey: true, repeat: true });
      await counted(2);
    });

    it('Escape in a value closes the find bar and leaves the value as typed, the caret in it', async () => {
      const { http } = await found('petr');
      const father = value(0, 'fields.father');
      father.textContent = TYPED;
      fireEvent.input(father);
      expect(key({ code: 'Escape', key: 'Escape' })).toBe(false);
      await waitFor(() => expect(queryElement('.find')).toBeNull());
      expect(father).toHaveFocus();
      expect(father.textContent).toBe(TYPED);
      expect(puts(http)).toEqual([]);
    });

    it('Escape with the caret nowhere closes the find bar', async () => {
      await found('petr');
      (document.activeElement as HTMLElement).blur();
      key({ code: 'Escape', key: 'Escape' });
      await waitFor(() => expect(queryElement('.find')).toBeNull());
    });

    it('with no find bar, Escape in a value puts back what it held', async () => {
      await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed();
      const father = value(0, 'fields.father');
      const before = father.textContent;
      select(father, 0, 5);
      father.textContent = TYPED;
      fireEvent.input(father);
      expect(key({ code: 'Escape', key: 'Escape' })).toBe(false);
      expect(father.textContent).toBe(before);
      expect(father).not.toHaveFocus();
    });
  });

  describe('the table of letters', () => {
    let noRects: () => void;

    beforeEach(() => {
      noRects = rangeRects({ top: 0, bottom: 0 });
      fakeInsertText();
    });

    afterEach(() => {
      noRects();
      dropInsertText();
    });

    const firstKey = () => getElement('.letters__key[data-code="KeyQ"]');

    it('Ctrl+L with the caret in a value opens the table, and pressed again closes it, the caret back', async () => {
      await mount();
      fireEvent.click(getElement('.part[data-part="p1"] .part__head'));
      const father = value(0, 'fields.father');
      select(father, 1, 1);
      expect(key({ code: 'KeyL', key: 'l', ctrlKey: true })).toBe(false);
      await waitFor(() => expect(firstKey()).toHaveFocus());
      expect(key({ code: 'KeyL', key: 'l', ctrlKey: true })).toBe(false);
      await waitFor(() => expect(queryElement('.letters')).toBeNull());
      expect(father).toHaveFocus();
    });

    it('Ctrl+L works in the find field, whose keys are its own, and the letter goes into the search', async () => {
      await mount();
      key({ code: 'KeyF', key: 'f', ctrlKey: true });
      const field = getElement<HTMLInputElement>('.find__field');
      await waitFor(() => expect(field).toHaveFocus());
      expect(key({ code: 'KeyL', key: 'l', ctrlKey: true })).toBe(false);
      await waitFor(() => expect(firstKey()).toHaveFocus());
      key({ code: 'KeyQ', key: 'q' });
      expect(field).toHaveFocus();
      expect(field.value).toBe('ѣ');
    });

    it('Ctrl+Shift+L is left to the browser', async () => {
      await mount();

      expect(key({
        code: 'KeyL', key: 'L', ctrlKey: true, shiftKey: true,
      })).toBe(true);

      expect(queryElement('.letters')).toBeNull();
    });
  });

  it('no shortcut fires while a dialog is open', async () => {
    const { image } = await mount();

    const leave = dialogStack.join({
      root: () => null, cancel: () => {}, forceCancel: () => {}, cycle: () => {},
    });

    key({ code: 'ArrowDown', altKey: true });
    key({ code: 'ArrowRight', ctrlKey: true });
    key({ code: 'KeyL', ctrlKey: true });
    await flush();
    leave();
    expect(queryElement('.mark--current')).toBeNull();
    expect(queryElement('.letters')).toBeNull();
    expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
  });

  it('while the transcript is locked, no mark is dismissed or made, but the scan still moves', async () => {
    const { http, image } = await mount();
    key({ code: 'ArrowDown', altKey: true });
    await landed();
    select(value(0, 'fields.father'), 0, 5);
    press('lock');
    key({ code: 'KeyD', ctrlKey: true });
    key({ code: 'KeyU', ctrlKey: true });
    key({ code: 'ArrowRight', ctrlKey: true });
    await flush();
    expect(puts(http)).toEqual([]);
    expect(image).toHaveAttribute('src', '/scans/a/r1b.jpg');
  });

  it('keys without a shortcut are left alone', async () => {
    await mount();
    expect(key({ code: 'KeyA', key: 'a' })).toBe(true);
    expect(key({ code: 'KeyN', ctrlKey: true, altKey: true })).toBe(true);
  });
});
