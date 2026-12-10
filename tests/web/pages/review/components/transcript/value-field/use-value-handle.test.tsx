import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import { useLayoutEffect } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { useEditing } from '@contexts/editing';
import type { Editing } from '@typings/editing-context';
import Transcript from '@pages/review/components/transcript';
import { reviewingAppState } from '../../../../../support/app-state';
import deferred from '../../../../../support/deferred';
import { type Route, ok } from '../../../../../support/fake-http';
import mountReview from '../../../../../support/mount-review';
import { onePart, payload } from '../../../../../support/books';
import { registers } from '../../../../../support/registers';
import { press } from '../../../../../support/review-probe';
import flush from '../../../../../support/flush';

const NAME = 'fields.name';
const driven: { editing: Editing | null } = { editing: null };

const Driver = () => {
  const editing = useEditing();

  useLayoutEffect(() => {
    driven.editing = editing;
  }, [editing]);

  return null;
};

const field = (container: Element, record = 0, key = NAME) => (
  container.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${key}"]`)!
);

const mount = async (routes: Record<string, Route> = {}) => {
  const ui = (
    <>
      <Transcript />
      <Driver />
    </>
  );

  const mounted = await mountReview(ui, {
    routes: { 'PUT /api/books/a': ok({ version: 'v2' }), ...routes },
  });

  fireEvent.click(mounted.container.querySelector('.part[data-part="p1"] .part__head')!);

  return mounted;
};

const saves = (http: { calls: readonly { method: string; path: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.method === 'PUT' && call.path === '/api/books/a')
    .map((call) => (call.body as { value: string }).value)
);

const typeIn = (element: HTMLElement, text: string) => {
  element.focus();
  // WHY: jsdom does not type into contenteditable; the browser's typing is pinned end to end.
  element.replaceChildren(text);
  fireEvent.input(element);
};

const watch = (element: HTMLElement) => {
  const observer = new MutationObserver(() => {});
  observer.observe(element, { childList: true, subtree: true, characterData: true });

  return observer;
};

const edit = (type: string, init: InputEventInit) => new InputEvent(type, {
  bubbles: true, cancelable: true, ...init,
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Reflect.set(document, 'execCommand', vi.fn(() => true));
});

afterEach(() => {
  Reflect.deleteProperty(document, 'execCommand');
  vi.restoreAllMocks();
  driven.editing = null;
});

describe('editing a value', () => {
  it('a value left is saved with the text it holds', async () => {
    const { container, http } = await mount();
    typeIn(field(container), 'Ivan Petrenko');
    act(() => field(container).blur());
    expect(await screen.findByText('version: v2')).toBeInTheDocument();
    expect(saves(http)).toEqual(['Ivan Petrenko']);
  });

  it('typing in a value is told to whoever follows what is typed', async () => {
    const { container } = await mount();
    const told = vi.fn();
    const stop = driven.editing!.onTyped(told);
    typeIn(field(container), 'Ivan Petrenko');
    expect(told).toHaveBeenCalledTimes(1);
    stop();
    typeIn(field(container), 'Ivan');
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('a value left for the repository bar is not saved yet', async () => {
    const { container, http } = await mount();
    const bar = document.createElement('div');
    bar.className = 'repository-bar';
    const pull = document.createElement('button');
    bar.append(pull);
    document.body.append(bar);
    typeIn(field(container), 'Ivan Petrenko');
    act(() => pull.focus());
    await flush();
    expect(saves(http)).toEqual([]);
    bar.remove();
  });

  it('holds the text as the server last stored it, and takes the text a save stored', async () => {
    const { container } = await mount();
    expect(field(container)).toHaveAttribute('data-saved', '__Ivan__ Petrenko');
    typeIn(field(container), 'Ivan');
    act(() => field(container).blur());
    await screen.findByText('version: v2');
    expect(field(container)).toHaveAttribute('data-saved', 'Ivan');
  });

  it('Enter ends the edit: the value is left and saved', async () => {
    const { container, http } = await mount();
    typeIn(field(container), 'Ivan P');
    const enter = fireEvent.keyDown(field(container), { key: 'Enter' });
    expect(enter).toBe(false);
    expect(document.activeElement).not.toBe(field(container));
    await screen.findByText('version: v2');
    expect(saves(http)).toEqual(['Ivan P']);
  });

  it('Enter that confirms a composition does not end the edit', async () => {
    const { container } = await mount();
    typeIn(field(container), 'Ivan P');
    expect(fireEvent.keyDown(field(container), { key: 'Enter', isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(field(container), { key: 'Enter', keyCode: 229 })).toBe(true);
    expect(document.activeElement).toBe(field(container));
  });

  it('changing the language does not drop a save that is waiting', async () => {
    const answers = [deferred<RawAnswer>(), deferred<RawAnswer>()];
    let asked = 0;

    const { container, http } = await mount({
      'PUT /api/books/a': () => {
        asked += 1;

        return answers[asked - 1]!.promise;
      },
      'PUT /api/settings': ok(reviewingAppState({ language: 'uk' })),
    });

    typeIn(field(container, 0), 'Ivan');
    typeIn(field(container, 1), 'Olena');
    act(() => field(container, 1).blur());
    await waitFor(() => expect(saves(http)).toHaveLength(1));
    press('speak uk');
    await flush();
    await act(async () => answers[0]!.resolve(ok({ version: 'v2' })));
    await waitFor(() => expect(saves(http)).toEqual(['Ivan', 'Olena']));
    await act(async () => answers[1]!.resolve(ok({ version: 'v3' })));
  });

  it('Alt+Enter does not end the edit', async () => {
    const { container } = await mount();
    typeIn(field(container), 'Ivan P');
    expect(fireEvent.keyDown(field(container), { key: 'Enter', altKey: true })).toBe(true);
    expect(document.activeElement).toBe(field(container));
  });

  it('Escape puts back what is saved, with its marks, and leaves the value', async () => {
    const { container, http } = await mount();
    typeIn(field(container), 'Ivan P');
    expect(fireEvent.keyDown(field(container), { key: 'Escape' })).toBe(false);

    expect(field(container).innerHTML)
      .toBe('<span class="mark mark--uncertain" data-kind="uncertain">Ivan</span> Petrenko');

    expect(document.activeElement).not.toBe(field(container));
    await flush();
    expect(saves(http)).toEqual([]);
  });

  it('pasted text goes in as one line of plain text', async () => {
    const { container } = await mount();
    field(container).focus();

    const pasted = fireEvent.paste(field(container), {
      clipboardData: { getData: (type: string) => (type === 'text/plain' ? 'Ivan\n  Petro\tvych' : '<b>x</b>') },
    });

    expect(pasted).toBe(false);
    expect(document.execCommand).toHaveBeenCalledWith('insertText', false, 'Ivan Petro vych');
  });

  it('nothing can be dropped into a value', async () => {
    const { container } = await mount();
    expect(fireEvent.drop(field(container))).toBe(false);
  });

  it('a value cannot be made bold, italic or underlined', async () => {
    const { container } = await mount();
    expect(field(container).dispatchEvent(edit('beforeinput', { inputType: 'formatBold' }))).toBe(false);

    expect(field(container).dispatchEvent(edit('beforeinput', { inputType: 'insertText', data: 'a' })))
      .toBe(true);
  });

  describe('the book and record a value is saved to', () => {
    it('a value changed while another book is being opened is never saved into the new book', async () => {
      const read = deferred<RawAnswer>();
      const { container, http } = await mount({ 'GET /api/books/b': () => read.promise });
      typeIn(field(container), 'Ivan');
      press('choose b');
      await waitFor(() => expect(http.calls.map((call) => call.path)).toContain('/api/books/b'));
      field(container).replaceChildren('Ivan Typed On');
      await act(async () => read.resolve(ok(payload(onePart()))));
      await screen.findByText('book: b at 1');
      await flush();
      const puts = http.calls.filter((call) => call.method === 'PUT');
      expect(puts.map((call) => call.path)).toEqual(['/api/books/a']);
      expect(puts[0]?.body).toMatchObject({ record: 'r1', value: 'Ivan' });
    });

    it('a value whose record is gone after the book was read again is dropped without a word, never sent to another record', async () => {
      let reads = 0;

      const withoutR1 = () => {
        const book = registers();
        const [p1, ...rest] = book.parts;

        return { ...book, parts: [{ ...p1!, records: p1!.records.slice(1) }, ...rest] };
      };

      const { container, http } = await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return ok(payload(reads === 1 ? registers() : withoutR1(), { version: `v${reads}` }));
        },
      });

      typeIn(field(container), 'Ivan');
      press('reopen');
      await screen.findByText('version: v2');
      await flush();
      expect(http.calls.filter((call) => call.method === 'PUT')).toEqual([]);
      expect(screen.getByText('notice: -')).toBeInTheDocument();
    });
  });

  describe('while an action holds the transcript', () => {
    it('a value says it is read-only, and says so no more once let go', async () => {
      const { container } = await mount();
      press('lock');
      expect(field(container)).toHaveAttribute('aria-readonly', 'true');
      press('unlock');
      expect(field(container)).not.toHaveAttribute('aria-readonly');
    });

    it('nothing can be typed, pasted, dropped or cut in a value', async () => {
      const { container } = await mount();
      field(container).focus();
      press('lock');
      const value = field(container);
      expect(value.dispatchEvent(edit('beforeinput', { inputType: 'insertText', data: 'a' }))).toBe(false);
      expect(fireEvent.paste(value, { clipboardData: { getData: () => 'x' } })).toBe(false);
      expect(document.execCommand).not.toHaveBeenCalled();
      expect(fireEvent.drop(value)).toBe(false);
      expect(fireEvent.cut(value)).toBe(false);
    });

    it('the value keeps its focus', async () => {
      const { container } = await mount();
      field(container).focus();
      press('lock');
      expect(document.activeElement).toBe(field(container));
    });
  });

  describe('what is drawn in a value', () => {
    it('a save of the text the value holds does not draw it again under the caret', async () => {
      const { container } = await mount();
      typeIn(field(container), 'Ivan Petrenko');
      const observer = watch(field(container));

      await act(async () => {
        await driven.editing!.flush();
      });

      expect(screen.getByText('name r1: Ivan Petrenko')).toBeInTheDocument();
      expect(observer.takeRecords()).toEqual([]);
      expect(field(container)).toHaveAttribute('data-saved', 'Ivan Petrenko');
      observer.disconnect();
    });

    it('typing on while a save is under way keeps the newer text', async () => {
      const answer = deferred<RawAnswer>();
      const { container } = await mount({ 'PUT /api/books/a': () => answer.promise });
      typeIn(field(container), 'Ivan P');
      let flushed: Promise<unknown> = Promise.resolve();

      act(() => {
        flushed = driven.editing!.flush();
      });

      await flush();
      field(container).replaceChildren('Ivan Petro');

      await act(async () => {
        answer.resolve(ok({ version: 'v2' }));
        await flushed;
      });

      expect(screen.getByText('name r1: Ivan P')).toBeInTheDocument();
      expect(field(container)).toHaveTextContent('Ivan Petro');
      expect(field(container)).toHaveAttribute('data-saved', 'Ivan P');
    });

    it('a value left unchanged is drawn again from its text, its stray markup gone', async () => {
      const { container } = await mount();
      const value = field(container);
      value.focus();
      value.querySelector('.mark')!.after(document.createElement('br'));
      act(() => value.blur());
      await flush();

      expect(value.innerHTML)
        .toBe('<span class="mark mark--uncertain" data-kind="uncertain">Ivan</span> Petrenko');
    });

    it('a value the file changed shows the file\'s text when read again, even while it is being typed in', async () => {
      let reads = 0;

      const { container } = await mount({
        'GET /api/books/a': () => {
          reads += 1;
          const name = reads === 1 ? '__Ivan__ Petrenko' : '__Iwan__ Petrenko';

          return ok({ book: registers(name), version: `v${reads}`, done: [] });
        },
      });

      typeIn(field(container), 'Typed');
      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(field(container)).toHaveTextContent('Iwan Petrenko');
      expect(field(container).querySelector('.mark')).not.toBeNull();
    });

    it('a book read again keeps text typed into a value the file did not change', async () => {
      let reads = 0;

      const { container } = await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return ok({ book: registers(), version: `v${reads}`, done: [] });
        },
      });

      typeIn(field(container), 'Typed');
      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(field(container)).toHaveTextContent('Typed');
      expect(field(container)).toHaveAttribute('data-saved', '__Ivan__ Petrenko');
    });

    it('a conflict on one value keeps the text typed into another', async () => {
      let reads = 0;

      const { container, http } = await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return ok({ book: registers(), version: `v${reads}`, done: [] });
        },
        'PUT /api/books/a': { status: 409, payload: { error: 'Changed on disk.' } },
      });

      typeIn(field(container), 'Ivan Conflicted');
      typeIn(field(container, 1), 'Olena Typed');
      await waitFor(() => expect(saves(http)).toEqual(['Ivan Conflicted']));
      await screen.findByText(/landed: placed#2/);
      await flush();
      expect(field(container, 1)).toHaveTextContent('Olena Typed');
    });
  });
});
