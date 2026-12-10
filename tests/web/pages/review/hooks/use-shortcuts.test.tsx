import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import { render as draw } from 'preact';
import { useRef } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { SyncProvider, useSync } from '@contexts/sync';
import type { Book } from '@typings/book';
import { ChangeState } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import FindBar from '@pages/review/components/find-bar';
import Scan from '@pages/review/components/scan';
import Transcript from '@pages/review/components/transcript';
import {
  fit, transformOf, zoomAt,
} from '@pages/review/models/scan-view';
import type { ScanCommands } from '@pages/review/types/scan-commands';
import useSelectionSlot from '@pages/review/hooks/use-selection-slot';
import useShortcuts from '@pages/review/hooks/use-shortcuts';
import { LOCAL, linked } from '../../../support/sync-views';
import rangeRects from '../../../support/range-rects';
import { press } from '../../../support/review-probe';
import { registers } from '../../../support/registers';
import mountReview from '../../../support/mount-review';
import { type Route, ok } from '../../../support/fake-http';
import deferred from '../../../support/deferred';
import flush from '../../../support/flush';

const PANE = {
  left: 0, top: 0, width: 800, height: 400,
};

const FIT = fit({ width: 400, height: 200 }, PANE);

const Keys = ({ scanRef }: { scanRef: { current: ScanCommands | null } }) => {
  useShortcuts(scanRef);
  useSelectionSlot();

  return null;
};

const PushAsked = () => <p>{`push asked: ${useSync().requestPush}`}</p>;

const Page = () => {
  const paneRef = useRef<HTMLDivElement>(null);
  const commandsRef = useRef<ScanCommands>(null);

  return (
    <SyncProvider>
      <IssuesProvider>
        <FindProvider>
          <Scan paneRef={paneRef} share={0.5} commandsRef={commandsRef} />
          <FindBar />
          <Transcript />
          <Keys scanRef={commandsRef} />
          <PushAsked />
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

  const image = mounted.container.querySelector<HTMLImageElement>('.scan__image')!;

  return { ...mounted, image };
};

const key = (init: KeyboardEventInit) => (
  fireEvent.keyDown(document.activeElement ?? document.body, init)
);

const value = (container: Element, record: number, name = 'fields.name') => (
  container.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${name}"]`)!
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

const landed = (container: Element) => waitFor(() => {
  expect(container.querySelector('.mark--current')).not.toBeNull();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    ...PANE, right: 800, bottom: 400, x: 0, y: 0, toJSON: () => ({}),
  });
});

afterEach(() => vi.restoreAllMocks());

describe('the review page’s shortcuts', () => {
  describe('issues', () => {
    it('Alt+↓ goes to the next issue: its record selected, the caret at the end of its mark', async () => {
      const { container } = await mount();
      expect(key({ code: 'ArrowDown', altKey: true })).toBe(false);
      await landed(container);
      const mark = value(container, 0).querySelector('.mark')!;
      expect(document.activeElement).toBe(value(container, 0));
      expect(mark).toHaveClass('mark--current');
      expect(mark.contains(document.getSelection()?.focusNode ?? null)).toBe(true);
      expect(mark.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    });

    it('F7 goes to the next issue and Shift+F7 to the previous one', async () => {
      const { container } = await mount();
      key({ key: 'F7', code: 'F7' });
      await landed(container);
      key({ key: 'F7', code: 'F7' });
      await screen.findByText('record: r2');
      key({ key: 'F7', code: 'F7', shiftKey: true });
      await screen.findByText('record: r1');
      await waitFor(() => expect(value(container, 0).querySelector('.mark')).toHaveClass('mark--current'));
    });

    it('Alt+↑ goes to the previous issue, the whole [unreadable] selected to be typed over', async () => {
      const { container } = await mount();
      key({ code: 'ArrowUp', altKey: true });
      await screen.findByText('record: r3');
      expect(document.getSelection()?.toString()).toBe('[unreadable]');
      expect(document.activeElement).toBe(value(container, 2));
    });

    it('Ctrl+D dismisses the current mark and keeps the caret in the value', async () => {
      const { container, http } = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed(container);
      expect(key({ code: 'KeyD', key: 'd', ctrlKey: true })).toBe(false);
      await screen.findByText('version: v2');
      expect(puts(http)).toEqual(['Ivan Petrenko']);
      expect(value(container, 0).querySelector('.mark')).toBeNull();
      expect(document.activeElement).toBe(value(container, 0));
    });

    it('Ctrl+D does nothing to a mark the caret is not in', async () => {
      const { container, http } = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed(container);
      key({ code: 'ArrowDown', altKey: true });
      await screen.findByText('record: r2');
      key({ code: 'ArrowDown', altKey: true });
      const father = value(container, 1, 'fields.father');
      await waitFor(() => expect(father.querySelector('.mark--unreadable')).toHaveClass('mark--current'));
      const typedOver = father.querySelector('.mark--unreadable')!;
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
      expect(father.querySelector('.mark--current')).toBeNull();
    });

    it('a held Ctrl+D dismisses one mark, not issue after issue', async () => {
      const { http, container } = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed(container);
      expect(key({ code: 'KeyD', ctrlKey: true, repeat: true })).toBe(false);
      await flush();
      expect(puts(http)).toEqual([]);
    });
  });

  describe('marking', () => {
    const selectFather = async () => {
      const mounted = await mount();
      key({ code: 'ArrowDown', altKey: true });
      await landed(mounted.container);
      select(value(mounted.container, 0, 'fields.father'), 0, 5);

      return mounted;
    };

    it('Ctrl+U marks the selected text uncertain', async () => {
      const { http } = await selectFather();
      expect(key({ code: 'KeyU', key: 'u', ctrlKey: true })).toBe(false);
      await screen.findByText('version: v2');
      expect(puts(http)).toEqual(['__Petro__']);
    });

    it('Ctrl+G marks the selected text a guess', async () => {
      const { http } = await selectFather();
      key({ code: 'KeyG', key: 'g', ctrlKey: true });
      await screen.findByText('version: v2');
      expect(puts(http)).toEqual(['~~Petro~~']);
    });

    it('Ctrl+R puts [unreadable] in place of the selected text', async () => {
      const { http } = await selectFather();
      key({ code: 'KeyR', key: 'r', ctrlKey: true });
      await screen.findByText('version: v2');
      expect(puts(http)).toEqual(['[unreadable]']);
    });

    it('Ctrl+U wraps exactly the selected word after a double space on the page', async () => {
      const { container, http } = await selectFather();
      const father = value(container, 0, 'fields.father');
      father.replaceChildren('Ivan  Petrenko');
      fireEvent.input(father);
      select(father, 6, 14);
      key({ code: 'KeyU', ctrlKey: true });
      await screen.findByText('version: v2');
      expect(puts(http)).toEqual(['Ivan __Petrenko__']);
      expect(father.querySelector('.mark')).toHaveTextContent(/^Petrenko$/);
    });

    it('Ctrl+R puts [unreadable] exactly in place of the word after a double space', async () => {
      const { container, http } = await selectFather();
      const father = value(container, 0, 'fields.father');
      father.replaceChildren('Ivan  Petrenko');
      fireEvent.input(father);
      select(father, 6, 14);
      key({ code: 'KeyR', ctrlKey: true });
      await screen.findByText('version: v2');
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
      expect(await screen.findByText('push asked: 1')).toBeInTheDocument();
    });

    it('Ctrl+K does nothing while there is nothing to send', async () => {
      await viewed(linked());
      key({ code: 'KeyK', ctrlKey: true });
      await flush();
      expect(screen.getByText('push asked: 0')).toBeInTheDocument();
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
      await waitFor(() => expect(document.querySelector('.record[data-record="2"]')).toHaveClass('record--selected'));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    });

    it('Alt+N after the last record not reviewed goes back to the first', async () => {
      await viewed(waiting(['r1', 'r3']));
      key({ code: 'KeyN', altKey: true });
      await waitFor(() => expect(document.querySelector('.record[data-record="2"]')).toHaveClass('record--selected'));
      key({ code: 'KeyN', altKey: true });
      await waitFor(() => expect(document.querySelector('.record[data-record="0"]')).toHaveClass('record--selected'));
    });

    it('Alt+N does nothing in a book opened before its own view arrives', async () => {
      const own = deferred<RawAnswer>();
      await viewed(waiting(['d2']), { 'GET /api/books/b/sync': () => own.promise });
      press('open b');
      await screen.findByText('book: b at 1');
      key({ code: 'KeyN', altKey: true });
      await flush();
      expect(screen.getByText('record: d1')).toBeInTheDocument();
      await act(async () => own.resolve(ok(waiting(['d2']))));
      await flush();
      key({ code: 'KeyN', altKey: true });
      expect(await screen.findByText('record: d2')).toBeInTheDocument();
    });

    it('Alt+N does nothing while the transcript is locked', async () => {
      await viewed(waiting(['r3']));
      press('lock');
      key({ code: 'KeyN', altKey: true });
      await flush();
      expect(screen.getByText('record: r1')).toBeInTheDocument();
    });
  });

  describe('find', () => {
    const field = () => screen.getByRole('textbox', { name: 'Find in the book' });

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
      await screen.findByText('1 of 2');
      // WHY: in the transcript the keys are the page's shortcuts; with words selected G could mark.
      select(value(mounted.container, 0, 'fields.father'), 0, 5);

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

      expect(screen.queryByRole('search')).not.toBeInTheDocument();
    });

    it('while the find bar is shown, Ctrl+G goes to the next match and Ctrl+Shift+G to the previous one', async () => {
      const { http } = await found('petr');
      expect(key({ code: 'KeyG', key: 'g', ctrlKey: true })).toBe(false);
      expect(await screen.findByText('2 of 2')).toBeInTheDocument();

      key({
        code: 'KeyG', key: 'G', ctrlKey: true, shiftKey: true,
      });

      expect(await screen.findByText('1 of 2')).toBeInTheDocument();
      expect(puts(http)).toEqual([]);
    });

    it('a held Ctrl+G goes on from match to match', async () => {
      await found('petr');
      key({ code: 'KeyG', ctrlKey: true, repeat: true });
      expect(await screen.findByText('2 of 2')).toBeInTheDocument();
    });
  });

  it('no shortcut fires while a dialog is open', async () => {
    const { image, container } = await mount();

    const leave = dialogStack.join({
      root: () => null, cancel: () => {}, forceCancel: () => {}, cycle: () => {},
    });

    key({ code: 'ArrowDown', altKey: true });
    key({ code: 'ArrowRight', ctrlKey: true });
    await flush();
    leave();
    expect(container.querySelector('.mark--current')).toBeNull();
    expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
  });

  it('while the transcript is locked, no mark is dismissed or made, but the scan still moves', async () => {
    const { http, image, container } = await mount();
    key({ code: 'ArrowDown', altKey: true });
    await landed(container);
    select(value(container, 0, 'fields.father'), 0, 5);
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
