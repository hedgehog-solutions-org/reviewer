import { fireEvent, screen, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { HistoryProvider } from '@contexts/history';
import { SyncProvider } from '@contexts/sync';
import type { LastLine } from '@typings/history';
import HistoryDialog from '@pages/review/components/history-dialog';
import Transcript from '@pages/review/components/transcript';
import { type Call, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import flush from '../../../../support/flush';

const cards = vi.hoisted(() => [] as number[]);

// WHY: a record card is memo'd, so its head is drawn only when the card itself is drawn again.
vi.mock('@pages/review/components/transcript/record/record-head', async (original) => {
  const { default: RecordHead } = await original<typeof import('@pages/review/components/transcript/record/record-head')>();

  return {
    default: (props: Parameters<typeof RecordHead>[0]) => {
      cards.push(props.index);

      return RecordHead(props);
    },
  };
});

const LINE: LastLine = { at: '2026-11-02T10:00:00Z', by: 'Ivan', action: 'changed' };

const VIEW = linked({
  written: { records: { r1: LINE, r2: LINE }, parts: { p1: LINE }, description: null },
});

const HISTORY = { entries: [LINE] };

const part = (id: string) => document.querySelector<HTMLElement>(`.part[data-part="${id}"]`)!;
const card = (index: number) => document.querySelector<HTMLElement>(`.record[data-record="${index}"]`)!;

const asked = (http: { calls: readonly Call[] }, path: string) => http.calls
  .filter((each) => each.path === path).length;

const mount = async () => {
  const mounted = await mountReview(
    <SyncProvider>
      <HistoryProvider>
        <Transcript />
        <HistoryDialog />
      </HistoryProvider>
    </SyncProvider>,
    {
      routes: {
        'GET /api/books/a/sync': ok(VIEW),
        'POST /api/books/a/sync/check': ok(VIEW),
        'GET /api/repositories': ok({ repositories: [] }),
        'GET /api/books/a/records/r1/history': ok(HISTORY),
        'GET /api/books/a/records/r2/history': ok(HISTORY),
        'GET /api/books/a/parts/p1/history': ok(HISTORY),
      },
    },
  );

  fireEvent.click(part('p1').querySelector('.part__head')!);
  await waitFor(() => expect(card(0).querySelector('.record__written')).toBeVisible());

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('the last lines of the transcript', () => {
  it('a record\'s last line opens its record\'s history', async () => {
    const { http } = await mount();
    fireEvent.click(card(0).querySelector('.record__last')!);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('.history__title')).toHaveTextContent('History of record 1 · Ivan Petrenko');
    expect(asked(http, '/api/books/a/records/r1/history')).toBe(1);
  });

  it('a part\'s last line opens the history of its status', async () => {
    const { http } = await mount();
    fireEvent.click(part('p1').querySelector('.part__last')!);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('.history__title')).toHaveTextContent('History of the status of «Births»');
    expect(asked(http, '/api/books/a/parts/p1/history')).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  });

  it('a part\'s last line does not fold or unfold its part', async () => {
    await mount();
    fireEvent.click(part('p1').querySelector('.part__last')!);
    await screen.findByRole('dialog');
    expect(part('p1').querySelector('.part__head')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  });

  it('a press on a line leaves the focus in the value being edited', async () => {
    await mount();
    expect(fireEvent.mouseDown(card(0).querySelector('.record__last')!)).toBe(false);
  });

  it('the line of another record selects it and opens its history, which stays open', async () => {
    await mount();
    const line = card(1).querySelector('.record__last')!;
    fireEvent.mouseDown(line);
    await screen.findByText('record: r2');
    fireEvent.click(line);
    await screen.findByRole('dialog');
    await flush();

    expect(screen.getByRole('dialog').querySelector('.history__title'))
      .toHaveTextContent('History of record 2 · Olena Koval');
  });

  it('opening a history draws no record card again', async () => {
    await mount();
    await flush();
    cards.length = 0;
    fireEvent.click(card(0).querySelector('.record__last')!);
    await screen.findByRole('dialog');
    await waitFor(() => expect(document.querySelector('.history__entry')).not.toBeNull());
    expect(cards).toEqual([]);
  });
});

describe('the selection and the history', () => {
  it('another record selected closes the history', async () => {
    await mount();
    fireEvent.click(card(0).querySelector('.record__last')!);
    await screen.findByRole('dialog');
    press('select r2');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
