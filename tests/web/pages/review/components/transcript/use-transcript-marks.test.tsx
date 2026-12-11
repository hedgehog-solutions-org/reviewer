import {
  act, fireEvent, waitFor,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SyncProvider } from '@contexts/sync';
import { ChangeKind, ChangeState, Review } from '@domain/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import type { SyncView } from '@typings/sync';
import Transcript from '@pages/review/components/transcript';
import { allElements, getElement } from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { press } from '../../../../support/review-probe';
import { LOCAL, linked } from '../../../../support/sync-views';
import { t } from '../../../../support/words';

const heads = vi.hoisted(() => [] as number[]);

vi.mock('@pages/review/components/transcript/record/record-head', async (original) => {
  const { default: RecordHead } = await original<typeof import('@pages/review/components/transcript/record/record-head')>();

  return {
    default: (props: Parameters<typeof RecordHead>[0]) => {
      heads.push(props.index);

      return RecordHead(props);
    },
  };
});

const UKRAINIAN = Translator.dictionaries[Language.Ukrainian];
const NOTE = 'Not a birth.';
const TYPED = 'Olena typed';
const ADDRESS = 'olena@example.org';

const CREATED = { at: '2026-11-27T10:00:00.000Z', by: 'Olena', action: 'created' };

const MARKED = linked({
  changes: [{
    kind: ChangeKind.Status, part: 'p1', key: 'part:p1', state: ChangeState.Rejected,
  }],
  changedHere: { records: ['r1'], parts: ['p1'], description: false },
  written: { records: { r1: CREATED, r3: CREATED }, parts: { p2: CREATED }, description: null },
  review: {
    records: {
      r2: {
        state: Review.Rejected, author: 'M', own: true, note: NOTE,
      },
      r3: { state: Review.Waiting, author: 'Ivan', own: false },
    },
    parts: { p2: { state: Review.Waiting, author: 'Ivan', own: false } },
    description: null,
  },
});

const card = (index: number) => getElement(`.record[data-record="${index}"]`);
const part = (id: string) => getElement(`.part[data-part="${id}"]`);
const unfold = (id: string) => fireEvent.click(getElement('.part__head', part(id)));

const mount = async (views: readonly SyncView[], routes: Readonly<Record<string, Route>> = {}) => {
  let checks = 0;

  const mounted = await mountReview(<SyncProvider><Transcript /></SyncProvider>, {
    routes: {
      'GET /api/books/a/sync': ok(views[0]),
      'POST /api/books/a/sync/check': () => {
        const view = views[Math.min(checks, views.length - 1)];
        checks += 1;

        return ok(view);
      },
      ...routes,
    },
  });

  unfold('p1');
  unfold('p2');
  const viewed = () => mounted.http.calls.some((call) => call.path === '/api/books/a/sync');
  await waitFor(() => expect(viewed()).toBe(true));

  await act(() => new Promise((resolve) => {
    setTimeout(resolve, 0);
  }));

  return mounted;
};

const checkAgain = () => act(async () => {
  window.dispatchEvent(new Event('online'));
});

beforeEach(() => {
  heads.length = 0;
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('<Transcript>', () => {
  it('a record changed here has the edge of its kind', async () => {
    await mount([MARKED]);
    const edge = getElement('.record__edge', card(0));
    expect(edge).toBeVisible();
    expect(edge).toHaveClass('record__edge--changed');
    expect(edge).toHaveAttribute('aria-label', t('markChangedTitle'));
  });

  it('a record has its last line in the repository in its head', async () => {
    await mount([MARKED]);
    const line = getElement('.record__head .record__written', card(0));
    expect(line).toBeVisible();
    expect(line).toHaveTextContent(t('lineWordCreated'));
  });

  it('a rejected record of this account has its chip in the chip\'s tone, and the moderator\'s note', async () => {
    await mount([MARKED]);
    const chip = getElement('.record__head .record__sync', card(1));
    expect(chip.textContent).toBe(t('markRecordRejected'));
    expect(card(1)).toHaveClass('record--tone-error');
    expect(getElement('.record__note', card(1)).textContent).toBe(NOTE);
  });

  it('a record waiting for a moderator is drawn as not reviewed', async () => {
    await mount([MARKED]);
    expect(card(2)).toHaveClass('record--unreviewed');
    expect(card(0)).not.toHaveClass('record--unreviewed');
  });

  it('a part\'s heading has the chip, line and edge of its status', async () => {
    await mount([MARKED]);
    expect(getElement('.part__head .part__edge', part('p1'))).toHaveClass('part__edge--changed');
    expect(getElement('.part__sync', part('p1')).textContent).toBe(t('markSuggestionRejected'));
    expect(part('p1')).toHaveClass('part--tone-error');
    expect(getElement('.part__written', part('p2'))).toBeVisible();
    expect(part('p2')).toHaveClass('part--unreviewed');
  });

  it('a book of no repository has no chip, line, note or edge', async () => {
    await mount([LOCAL]);
    const shown = allElements('.record__sync:not([hidden]), .record__written:not([hidden]), .record__note:not([hidden]), .record__edge:not([hidden]), .part__sync:not([hidden]), .part__edge:not([hidden])');
    expect(shown).toHaveLength(0);
  });

  it('a press on a chip or a line keeps the focus in the value being edited, and no address is drawn', async () => {
    await mount([linked({
      written: { records: { r1: { ...CREATED, email: ADDRESS } }, parts: {}, description: null },
      review: { records: { r1: { state: Review.Rejected, author: 'M', own: true } }, parts: {}, description: null },
    })]);

    expect(fireEvent.mouseDown(getElement('.record__sync', card(0)))).toBe(false);
    expect(fireEvent.mouseDown(getElement('.record__last', card(0)))).toBe(false);
    expect(card(0).textContent).not.toContain(ADDRESS);
  });

  it('a view that changes one record draws that one card again', async () => {
    await mount([linked(), linked({ changedHere: { records: ['r2'], parts: [], description: false } })]);
    heads.length = 0;
    await checkAgain();
    await waitFor(() => expect(getElement('.record__edge', card(1))).toBeVisible());
    expect(heads).toEqual([1]);
  });

  it('a new view redraws chips without rewriting any value\'s element', async () => {
    await mount([linked(), MARKED]);
    const value = getElement('.value[data-key="fields.name"]', card(1));
    const text = value.firstChild!;
    text.textContent = TYPED;
    fireEvent.input(value);
    await checkAgain();
    await waitFor(() => expect(getElement('.record__sync', card(1))).toBeVisible());
    expect(getElement('.value[data-key="fields.name"]', card(1))).toBe(value);
    expect(value.firstChild).toBe(text);
    expect(value.textContent).toContain(TYPED);
  });

  it('a part unfolded anew has its records\' marks', async () => {
    await mount([MARKED]);
    unfold('p1');
    unfold('p1');
    expect(getElement('.record__edge', card(0))).toBeVisible();
  });

  it('another language draws every mark in it', async () => {
    await mount([MARKED]);
    press('speak uk');
    await waitFor(() => expect(getElement('.record__sync', card(1)).textContent).toBe(UKRAINIAN.markRecordRejected));
    expect(getElement('.record__edge', card(0))).toHaveAttribute('aria-label', UKRAINIAN.markChangedTitle);
  });
});
