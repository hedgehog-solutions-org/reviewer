import { fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { HistoryProvider } from '@contexts/history';
import { SyncProvider } from '@contexts/sync';
import type { LastLine } from '@typings/history';
import HistoryDialog from '@pages/review/components/history-dialog';
import Transcript from '@pages/review/components/transcript';
import { type Call, ok } from '../../../../support/fake-http';
import { findElement, getElement, queryElement } from '../../../../support/elements';
import mountReview from '../../../../support/mount-review';
import { findProbeReading } from '../../../../support/probe-reading';
import { press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import flush from '../../../../support/flush';
import { t } from '../../../../support/words';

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

const HISTORY = { entries: [{ ...LINE, email: 'ivan@example.org' }] };

const part = (id: string) => getElement(`.part[data-part="${id}"]`);
const card = (index: number) => getElement(`.record[data-record="${index}"]`);
const historyTitle = () => getElement('.history__title', getElement('.dialog.history'));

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

  fireEvent.click(getElement('.part__head', part('p1')));
  await waitFor(() => expect(getElement('.record__written', card(0))).toBeVisible());

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('<Transcript>', () => {
  describe('the last lines of the transcript', () => {
    it('a record\'s last line opens its record\'s history', async () => {
      const { http } = await mount();
      fireEvent.click(getElement('.record__last', card(0)));
      await findElement('.dialog.history');
      expect(historyTitle().textContent).toBe(t('historyOfRecord', { title: '1 · Ivan Petrenko' }));
      expect(asked(http, '/api/books/a/records/r1/history')).toBe(1);
    });

    it('a part\'s last line opens the history of its status', async () => {
      const { http } = await mount();
      fireEvent.click(getElement('.part__last', part('p1')));
      await findElement('.dialog.history');
      expect(historyTitle().textContent).toBe(t('historyOfStatus', { part: 'Births' }));
      expect(asked(http, '/api/books/a/parts/p1/history')).toBe(1);
      fireEvent.click(getElement('.history__close'));
    });

    it('a part\'s last line does not fold or unfold its part', async () => {
      await mount();
      fireEvent.click(getElement('.part__last', part('p1')));
      await findElement('.dialog.history');
      expect(getElement('.part__head', part('p1'))).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(getElement('.history__close'));
    });

    it('a press on a line leaves the focus in the value being edited', async () => {
      await mount();
      expect(fireEvent.mouseDown(getElement('.record__last', card(0)))).toBe(false);
    });

    it('the line of another record selects it and opens its history, which stays open', async () => {
      await mount();
      const line = getElement('.record__last', card(1));
      fireEvent.mouseDown(line);
      await findProbeReading('record', 'r2');
      fireEvent.click(line);
      await findElement('.dialog.history');
      await flush();

      expect(historyTitle().textContent).toBe(t('historyOfRecord', { title: '2 · Olena Koval' }));
    });

    it('opening a history draws no record card again', async () => {
      await mount();
      await flush();
      cards.length = 0;
      fireEvent.click(getElement('.record__last', card(0)));
      await findElement('.dialog.history');
      await waitFor(() => expect(queryElement('.history__entry')).not.toBeNull());
      expect(cards).toEqual([]);
    });
  });

  describe('the selection and the history', () => {
    it('another record selected closes the history', async () => {
      await mount();
      fireEvent.click(getElement('.record__last', card(0)));
      await findElement('.dialog.history');
      press('select r2');
      await waitFor(() => expect(queryElement('.dialog')).toBeNull());
    });
  });
});
