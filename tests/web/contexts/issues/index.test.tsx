import {
  act, fireEvent, waitFor,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import type { Book } from '@typings/book';
import Direction from '@domain/direction';
import { MarkKind } from '@domain/marked-text';
import type { Selected, Slot } from '@typings/issue-slots';
import Transcript from '@pages/review/components/transcript';
import { IssuesProvider, useIssues } from '@contexts/issues';
import { reviewingAppState } from '../../support/app-state';
import { entry, part, payload } from '../../support/books';
import deferred from '../../support/deferred';
import { type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { press } from '../../support/review-probe';
import flush from '../../support/flush';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { t } from '../../support/words';

const NAME = 'fields.name';
const FATHER = 'fields.father';
const TOO_LONG = 'Too long.';
const BROKEN = 'Broken.';
const NO_PERMISSION = 'No permission.';
// WHY: the review probe adds this to the notice line of an error.
const ERROR = ' (error)';

const marked = (name: string): Book => ({
  title: 'Deaths',
  parts: [{
    ...part('q1', [
      { id: 'd1', scans: [], fields: { name: 'Anna' } },
      { id: 'd2', scans: [], fields: { name } },
    ]),
    fields: [{ key: 'name', label: { en: 'Name' } }],
  }],
});

const slotText = (slot: Slot | null) => (
  slot ? `${slot.record} ${slot.key} ${slot.idx}${slot.vacant ? ' vacant' : ''}` : '-'
);

const Act = ({ name, run }: { name: string; run: () => unknown }) => (
  <button
    type="button"
    onClick={() => {
      run();
    }}
  >
    {name}
  </button>
);

const IssuesProbe = ({ selected }: { selected: Selected | null }) => {
  const issues = useIssues();
  const { request } = issues;

  return (
    <div>
      <p>{`issues: ${issues.position}/${issues.total}`}</p>
      <p>{`current: ${slotText(issues.current)}`}</p>
      <p>{`current mark: ${issues.currentMark?.kind ?? '-'}`}</p>
      <p>{`can mark: ${issues.canMark ? 'yes' : 'no'}, wrap: ${issues.canWrap ? 'yes' : 'no'}`}</p>
      <p>{`request: ${request ? `${slotText(request.slot)}${request.caret ? ' caret' : ' card'}` : '-'}`}</p>
      <Act name="next issue" run={() => issues.goto(Direction.Forward)} />
      <Act name="previous issue" run={() => issues.goto(Direction.Back)} />
      <Act name="dismiss" run={() => issues.dismiss()} />
      <Act name="mark uncertain" run={() => issues.mark(MarkKind.Uncertain)} />
      <Act name="mark unreadable" run={() => issues.mark(MarkKind.Unreadable)} />
      <Act name="select" run={() => issues.follow(null, selected)} />
      <Act name="text changed" run={() => issues.recount()} />
      <Act
        name="caret on r2's mark"
        run={() => issues.follow({
          record: 1, key: NAME, idx: 0, vacant: false,
        }, null)}
      />
    </div>
  );
};

interface Options {
  readonly books?: readonly ReturnType<typeof entry>[];
  readonly routes?: Record<string, Route>;
  readonly selected?: Selected | null;
}

const mount = async ({ books, routes = {}, selected = null }: Options = {}) => {
  const mounted = await mountReview(
    <IssuesProvider>
      <Transcript />
      <IssuesProbe selected={selected} />
    </IssuesProvider>,
    {
      routes: {
        'PUT /api/books/a': ok({ version: 'v2' }),
        'GET /api/books/b': ok(payload(marked('Ivan __Koval__ ~~Petro~~'))),
        ...(books ? { 'GET /api/books': ok(books) } : {}),
        ...routes,
      },
      state: reviewingAppState(),
    },
  );

  await findProbeReading('issues', '0/3');

  return mounted;
};

const field = (container: Element, record: number, key = NAME) => (
  container.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${key}"]`)!
);

const unfold = (container: Element, id: string) => {
  fireEvent.click(container.querySelector(`.part[data-part="${id}"] .part__head`)!);
};

const typeIn = (element: HTMLElement, text: string) => {
  element.focus();
  // WHY: jsdom does not type into contenteditable; the browser's typing is pinned end to end.
  element.replaceChildren(text);
  fireEvent.input(element);
};

const asked = (http: { calls: readonly { method: string; path: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.path !== '/api/repositories/refresh')
    .filter((call) => call.method !== 'GET' || call.path.startsWith('/api/books/'))
    .map((call) => `${call.method} ${call.path}${call.method === 'PUT' ? ` ${(call.body as { value: string }).value}` : ''}`)
);

const TWO_BOOKS = [entry('a', { issues: 3 }), entry('b', { issues: 2 })];

describe('<IssuesProvider>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('landing in a book', () => {
    it('a book opened afresh lands before its first issue', async () => {
      await mount();
      expect(probeReading('current')).toBe(`0 ${NAME} 0 vacant`);
      expect(probeReading('current mark')).toBe('-');
    });

    it('a book of several parts stays folded: nothing is selected or shown for its first issue', async () => {
      await mount();
      expect(probeReading('request')).toBe('-');
      expect(probeReading('open')).toBe('');
    });

    it('a book of one part opened afresh selects the record of its first issue and shows its card', async () => {
      await mount();
      press('choose b');
      await findProbeReading('request', `1 ${NAME} 0 vacant card`);
      expect(probeReading('record')).toBe('d2');
    });

    it('a book read again has no current issue', async () => {
      await mount();
      press('next issue');
      await findProbeReading('current', `0 ${NAME} 0`);
      press('reopen');
      await findProbeReading('current', '-');
    });
  });

  describe('moving through the issues of the book', () => {
    it('the next issue is the first one, its record selected and the caret asked for on it', async () => {
      await mount();
      press('next issue');
      await findProbeReading('current', `0 ${NAME} 0`);
      expect(probeReading('request')).toBe(`0 ${NAME} 0 caret`);
      expect(probeReading('record')).toBe('r1');
      expect(probeReading('issues')).toBe('1/3');
      expect(probeReading('current mark')).toBe('uncertain');
    });

    it('each next issue is the one after, and the previous one goes back', async () => {
      await mount();
      press('next issue');
      await findProbeReading('issues', '1/3');
      press('next issue');
      await findProbeReading('current', `1 ${NAME} 0`);
      press('previous issue');
      await findProbeReading('current', `0 ${NAME} 0`);
    });

    it('a value being typed is saved before moving on', async () => {
      const { container, http } = await mount();
      unfold(container, 'p1');
      typeIn(field(container, 0, FATHER), 'Petro Ivanovych');
      press('next issue');
      await findProbeReading('current', `0 ${NAME} 0`);
      expect(asked(http)).toEqual(['GET /api/books/a', 'PUT /api/books/a Petro Ivanovych']);
    });

    it('a value that cannot be saved keeps the place, and the notice says why', async () => {
      const { container } = await mount({
        routes: { 'PUT /api/books/a': { status: 422, payload: { error: TOO_LONG } } },
      });

      unfold(container, 'p1');
      typeIn(field(container, 0, FATHER), 'Petro Ivanovych');
      press('next issue');
      await findProbeReading('notice', `${t('notSaved', { reason: TOO_LONG })}${ERROR}`);
      expect(probeReading('current')).toBe(`0 ${NAME} 0 vacant`);
    });

    it('a caret moved is not a reason to count again', async () => {
      const { container } = await mount();
      unfold(container, 'p1');
      typeIn(field(container, 0), 'Ivan Petrenko');
      press('select');
      await flush();
      expect(probeReading('issues')).toBe('0/3');
    });

    it('typing that takes a mark away is counted at once', async () => {
      const { container } = await mount();
      unfold(container, 'p1');
      typeIn(field(container, 0), 'Ivan Petrenko');
      press('text changed');
      await findProbeReading('issues', '0/2');
    });

    it('a step answered after another book was opened does not move in that book', async () => {
      const save = deferred<RawAnswer>();

      const { container } = await mount({
        books: TWO_BOOKS, routes: { 'PUT /api/books/a': () => save.promise },
      });

      unfold(container, 'p1');
      typeIn(field(container, 0, FATHER), 'Petro Ivanovych');
      press('next issue');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => save.resolve(ok({ version: 'v2' })));
      await flush();
      expect(probeReading('current')).toBe(`1 ${NAME} 0 vacant`);
    });
  });

  describe('moving across books', () => {
    const pastTheEnd = async () => {
      press('next issue');
      await findProbeReading('issues', '1/3');
      press('next issue');
      await findProbeReading('issues', '2/3');
      press('next issue');
      await findProbeReading('issues', '3/3');
      press('next issue');
    };

    it('past the last issue of the book is the first issue of the next book with issues', async () => {
      const { http } = await mount({ books: TWO_BOOKS });
      await pastTheEnd();
      await findProbeReading('current', `1 ${NAME} 0`);
      expect(probeReading('book')).toBe('b at 1');
      expect(probeReading('request')).toBe(`1 ${NAME} 0 caret`);
      expect(asked(http)).toEqual(['GET /api/books/a', 'GET /api/books/b']);
    });

    it('books without issues and books that cannot be read are passed over', async () => {
      const books = [entry('a', { issues: 3 }), entry('b'), entry('c', { error: true, issues: 4 }), entry('d', { issues: 1 })];

      const { http } = await mount({
        books, routes: { 'GET /api/books/d': ok(payload(marked('~~Olha~~'))) },
      });

      await pastTheEnd();
      await findProbeReading('book', 'd at 3');
      expect(asked(http)).toEqual(['GET /api/books/a', 'GET /api/books/d']);
    });

    it('before the first issue is the last issue of the book before, round the list', async () => {
      await mount({ books: TWO_BOOKS });
      press('previous issue');
      await findProbeReading('current', `1 ${NAME} 1`);
      expect(probeReading('book')).toBe('b at 1');
      expect(probeReading('current mark')).toBe('guess');
    });

    it('a book that does not open is passed over, and the notice says why', async () => {
      const books = [entry('a', { issues: 3 }), entry('b', { issues: 2 }), entry('c', { issues: 1 })];

      await mount({
        books,
        routes: {
          'GET /api/books/b': { status: 422, payload: { error: BROKEN } },
          'GET /api/books/c': ok(payload(marked('~~Olha~~'))),
        },
      });

      await pastTheEnd();
      await findProbeReading('book', 'c at 2');
      expect(probeReading('notice')).toBe(`${t('cannotOpen', { name: 'b', reason: BROKEN })}${ERROR}`);
    });

    it('with no other book with issues, the first issue of the same book follows its last', async () => {
      const { http } = await mount({ books: [entry('a', { issues: 3 }), entry('b')] });
      await pastTheEnd();
      await findProbeReading('issues', '1/3');
      expect(asked(http)).toEqual(['GET /api/books/a']);
    });

    it('another book is not opened while the transcript is locked', async () => {
      const { http } = await mount({ books: TWO_BOOKS });
      press('next issue');
      await findProbeReading('issues', '1/3');
      press('next issue');
      await findProbeReading('issues', '2/3');
      press('next issue');
      await findProbeReading('issues', '3/3');
      press('lock');
      press('next issue');
      await flush();
      expect(probeReading('book')).toBe('a at 0');
      expect(asked(http)).toEqual(['GET /api/books/a']);
    });

    it('the book is left only once the value being typed is saved', async () => {
      const { container, http } = await mount({ books: TWO_BOOKS });
      press('previous issue');
      await findProbeReading('book', 'b at 1');
      press('open a');
      await findProbeReading('book', 'a at 0');
      unfold(container, 'p2');
      typeIn(field(container, 2), 'Taras [unreadable] Koval');
      await pastTheEnd();
      await findProbeReading('book', 'b at 1');
      expect(asked(http).slice(-2)).toEqual(['PUT /api/books/a Taras [unreadable] Koval', 'GET /api/books/b']);
    });
  });

  describe('moving across books whose listed issues are out of date', () => {
    const walk = async () => {
      press('next issue');
      await findProbeReading('issues', '1/3');
      press('next issue');
      await findProbeReading('issues', '2/3');
      press('next issue');
      await findProbeReading('issues', '3/3');
      press('next issue');
    };

    const none = ok(payload(marked('Ivan')));
    const one = ok(payload(marked('~~Olha~~')));

    it('a book listed with issues that opens with none is passed over and the next book is reached', async () => {
      const books = [entry('a', { issues: 3 }), entry('b', { issues: 2 }), entry('c', { issues: 1 })];
      const { http } = await mount({ books, routes: { 'GET /api/books/b': none, 'GET /api/books/c': one } });
      await walk();
      await findProbeReading('book', 'c at 2');
      await findProbeReading('current', `1 ${NAME} 0`);
      expect(asked(http)).toEqual(['GET /api/books/a', 'GET /api/books/b', 'GET /api/books/c']);
    });

    it('a book that opens with no issues does not make the walk skip an extra book', async () => {
      const books = [entry('a', { issues: 3 }), entry('b', { issues: 2 }), entry('c', { issues: 1 }), entry('d', { issues: 1 })];

      await mount({
        books,
        routes: { 'GET /api/books/b': none, 'GET /api/books/c': one, 'GET /api/books/d': one },
      });

      await walk();
      await findProbeReading('current', `1 ${NAME} 0`);
      expect(probeReading('book')).toBe('c at 2');
    });

    it('choosing a book while Alt+↓ walks across books ends the walk', async () => {
      const read = deferred<RawAnswer>();
      const chosen = deferred<RawAnswer>();

      const books = [
        entry('a', { issues: 3 }), entry('b', { issues: 2 }), entry('c', { issues: 1 }), entry('d'),
      ];

      const { http } = await mount({
        books,
        routes: {
          'GET /api/books/b': () => read.promise,
          'GET /api/books/c': one,
          'GET /api/books/d': () => chosen.promise,
        },
      });

      await walk();
      await waitFor(() => expect(asked(http)).toContain('GET /api/books/b'));
      press('open d');
      await waitFor(() => expect(asked(http)).toContain('GET /api/books/d'));
      await act(async () => read.resolve(ok(payload(marked('~~Olha~~')))));
      await flush();
      await act(async () => chosen.resolve(ok(payload(marked('Olha')))));
      await findProbeReading('book', 'd at 3');
      expect(asked(http)).toEqual(['GET /api/books/a', 'GET /api/books/b', 'GET /api/books/d']);
    });

    it('a walk whose book was replaced by one the person opened stops there', async () => {
      const read = deferred<RawAnswer>();
      const books = [entry('a', { issues: 3 }), entry('b', { issues: 2 }), entry('c', { issues: 1 })];

      const { http } = await mount({
        books, routes: { 'GET /api/books/b': () => read.promise, 'GET /api/books/c': one },
      });

      await walk();
      await waitFor(() => expect(asked(http)).toContain('GET /api/books/b'));
      press('open c');
      await findProbeReading('book', 'c at 2');
      await act(async () => read.resolve(ok(payload(marked('~~Olha~~')))));
      await flush();
      expect(probeReading('book')).toBe('c at 2');
      expect(probeReading('current')).toBe(`1 ${NAME} 0 vacant`);
      expect(asked(http)).toEqual(['GET /api/books/a', 'GET /api/books/b', 'GET /api/books/c']);
    });
  });

  describe('dismissing a mark', () => {
    it('one dismiss at a time: another mark is not dismissed while the first is being saved', async () => {
      const save = deferred<RawAnswer>();
      const { http } = await mount({ routes: { 'PUT /api/books/a': () => save.promise } });
      press('next issue');
      await findProbeReading('current mark', 'uncertain');
      press('dismiss');
      await waitFor(() => expect(asked(http)).toHaveLength(2));
      press("caret on r2's mark");
      await findProbeReading('current mark', 'guess');
      press('dismiss');
      await flush();
      expect(asked(http)).toEqual(['GET /api/books/a', 'PUT /api/books/a Ivan Petrenko']);
      await act(async () => save.resolve(ok({ version: 'v2' })));
    });

    it('takes the mark away, keeps its text and saves the value', async () => {
      const { http } = await mount();
      press('next issue');
      await findProbeReading('current mark', 'uncertain');
      press('dismiss');
      await findProbeReading('issues', '0/2');
      await findProbeReading('version', 'v2');
      expect(asked(http)).toEqual(['GET /api/books/a', 'PUT /api/books/a Ivan Petrenko']);
    });

    it('a dismiss the server refuses counts the mark again', async () => {
      await mount({ routes: { 'PUT /api/books/a': { status: 422, payload: { error: NO_PERMISSION } } } });
      press('next issue');
      await findProbeReading('current mark', 'uncertain');
      press('dismiss');
      await findProbeReading('notice', `${t('notSaved', { reason: NO_PERMISSION })}${ERROR}`);
      await findProbeReading('issues', '0/3');
    });

    it('the next issue after a dismiss is the one after the mark taken away', async () => {
      await mount();
      press('next issue');
      await findProbeReading('current mark', 'uncertain');
      press('dismiss');
      await findProbeReading('current', `0 ${NAME} 0 vacant`);
      await findProbeReading('version', 'v2');
      press('next issue');
      await findProbeReading('current', `1 ${NAME} 0`);
    });

    it('an [unreadable] is not dismissed: it is typed over', async () => {
      const { http } = await mount();
      press('previous issue');
      await findProbeReading('current mark', 'unreadable');
      press('dismiss');
      await flush();
      expect(asked(http)).toEqual(['GET /api/books/a']);
    });

    it('nothing is dismissed while the transcript is locked', async () => {
      const { http } = await mount();
      press('next issue');
      await findProbeReading('current mark', 'uncertain');
      press('lock');
      press('dismiss');
      await flush();
      expect(asked(http)).toEqual(['GET /api/books/a']);
    });

    it('nothing is dismissed while no mark is current', async () => {
      const { http } = await mount();
      press('dismiss');
      await flush();
      expect(asked(http)).toEqual(['GET /api/books/a']);
    });
  });

  describe('marking the selection', () => {
    const father = (start: number, end: number): Selected => ({
      record: 0, key: FATHER, start, end,
    });

    it('wraps the selected text, saves the value and makes the new mark current', async () => {
      const { container, http } = await mount({ selected: father(0, 5) });
      unfold(container, 'p1');
      press('select');
      await findProbeReading('can mark', 'yes, wrap: yes');
      press('mark uncertain');
      await findProbeReading('current', `0 ${FATHER} 0`);
      expect(probeReading('issues')).toBe('2/4');
      await findProbeReading('version', 'v2');
      expect(asked(http)).toEqual(['GET /api/books/a', 'PUT /api/books/a __Petro__']);
    });

    it('a caret can take [unreadable] but cannot be wrapped', async () => {
      const { container, http } = await mount({ selected: father(5, 5) });
      unfold(container, 'p1');
      press('select');
      await findProbeReading('can mark', 'yes, wrap: no');
      press('mark uncertain');
      await flush();
      expect(asked(http)).toEqual(['GET /api/books/a']);
      press('mark unreadable');
      await findProbeReading('version', 'v2');
      expect(asked(http)).toEqual(['GET /api/books/a', 'PUT /api/books/a Petro[unreadable]']);
    });

    it('a selection reaching into a mark cannot be marked', async () => {
      await mount({
        selected: {
          record: 0, key: NAME, start: 2, end: 7,
        },
      });

      press('select');
      await findProbeReading('can mark', 'no, wrap: no');
    });

    it('nothing is marked while the transcript is locked', async () => {
      const { container, http } = await mount({ selected: father(0, 5) });
      unfold(container, 'p1');
      press('select');
      press('lock');
      press('mark uncertain');
      await flush();
      expect(asked(http)).toEqual(['GET /api/books/a']);
    });
  });
});
