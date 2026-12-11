import { fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { EditingProvider } from '@contexts/editing';
import { useReview } from '@contexts/review';
import type { Book } from '@typings/book';
import Transcript from '@pages/review/components/transcript';
import { reviewingAppState } from '../../../../support/app-state';
import { entry, payload } from '../../../../support/books';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import fakeHttp, { ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { findProbeReading } from '../../../../support/probe-reading';
import { noParts, registers } from '../../../../support/registers';
import renderApp from '../../../../support/render-app';
import { ReviewProviders, press } from '../../../../support/review-probe';
import { t } from '../../../../support/words';

const OLENA = 'Olena';

const transcriptBox = () => getElement('.transcript');

const card = (index: number) => getElement(`.record[data-record="${index}"]`);

const unfold = (part: string) => {
  fireEvent.click(getElement(`.part[data-part="${part}"] .part__head`));
};

const rect = (top: number, height: number) => DOMRect.fromRect({ y: top, height });

const bare = <ReviewProviders><EditingProvider><Transcript /></EditingProvider></ReviewProviders>;

const tickOf = (index: number) => getElement<HTMLInputElement>('.record__tick', card(index));

const nameOf = (index: number) => getElement('.value[data-key="fields.name"]', card(index));

const Handing = ({ book }: { book: Book }) => {
  const { takeDocument } = useReview();

  return (
    <button type="button" className="probe__hand-in" onClick={() => takeDocument('a', book, 'v7')}>
      hand in
    </button>
  );
};

const r2MovedToP2 = (): Book => {
  const book = registers();
  const [p1, p2, p3] = book.parts;
  const [r1, r2] = p1!.records;

  return {
    ...book,
    parts: [{ ...p1!, records: [r1!] }, { ...p2!, records: [r2!, ...p2!.records] }, p3!],
  };
};

const r2First = (): Book => {
  const book = registers();
  const [p1, ...rest] = book.parts;
  const [r1, r2] = p1!.records;

  return { ...book, parts: [{ ...p1!, records: [r2!, r1!] }, ...rest] };
};

const withoutR2 = (): Book => {
  const book = registers();
  const [p1, ...rest] = book.parts;

  return { ...book, parts: [{ ...p1!, records: p1!.records.slice(0, 1) }, ...rest] };
};

const readsAgainAs = (later: () => Book) => {
  let reads = 0;

  return {
    'GET /api/books/a': () => {
      reads += 1;

      return ok({ book: reads === 1 ? registers() : later(), version: `v${reads}`, done: [] });
    },
  };
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<Transcript>', () => {
  describe('with nothing to draw', () => {
    it('says it is opening, over the shape of a book\'s parts, until the first book is on the page', async () => {
      const book = deferred<RawAnswer>();

      const http = fakeHttp({
        'GET /api/books': ok([entry('a')]),
        'GET /api/books/a': () => book.promise,
      });

      renderApp(bare, { http, state: reviewingAppState() });
      const skeleton = getElement('.transcript__skeleton');
      expect(skeleton).toHaveClass('skeleton');
      expect(skeleton.closest('[aria-busy="true"]')).toBeNull();
      await waitFor(() => expect(getElement('.skeleton__label', skeleton).textContent).toBe(t('opening')));
      expect(getElement('.skeleton__label', skeleton)).toHaveAttribute('lang', 'en');
      expect(transcriptBox()).toHaveAttribute('lang', 'uk');
      book.resolve(ok(payload(registers())));
      await waitFor(() => expect(allElements('.part')).not.toHaveLength(0));
      expect(queryElement('.transcript__skeleton')).toBeNull();
      expect(transcriptBox()).toHaveAttribute('aria-busy', 'false');
    });

    it('draws nothing once it is known that no book comes', async () => {
      const http = fakeHttp({
        'GET /api/books': ok([entry('a')]),
        'GET /api/books/a': { status: 500, payload: { error: 'broken' } },
      });

      renderApp(bare, { http, state: reviewingAppState() });
      await waitFor(() => expect(transcriptBox()).toBeEmptyDOMElement());
      expect(transcriptBox()).toHaveAttribute('aria-busy', 'false');
    });

    it('a folder with no usable book says so', async () => {
      const http = fakeHttp({ 'GET /api/books': ok([]) });
      renderApp(bare, { http, state: reviewingAppState() });
      expect((await findElement('.transcript__empty')).textContent).toBe(t('noBooks'));
    });

    it('a book with no parts says it has no records', async () => {
      await mountReview(<Transcript />, { book: noParts() });
      expect(getElement('.transcript__empty').textContent).toBe(t('noRecords'));
    });
  });

  describe('where the reader is', () => {
    it('a book opened afresh is shown from its top', async () => {
      await mountReview(<Transcript />);
      transcriptBox().scrollTop = 300;
      press('open b');
      await findProbeReading('book', 'b at 1');
      expect(transcriptBox().scrollTop).toBe(0);
    });

    it('the remembered record is scrolled to the top when the folder is entered', async () => {
      await mountReview(<Transcript />, {
        state: reviewingAppState({ position: { book: 'a', record: 'r3' } }),
      });

      await findProbeReading('revealed', '2#1');
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });

      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts)
        .toEqual([card(2)]);
    });

    it('the book read again keeps the record seen at the top where it was on screen', async () => {
      await mountReview(<Transcript />);
      unfold('p1');
      const transcript = transcriptBox();
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));

      vi.spyOn(getElement('.part[data-part="p1"]'), 'getBoundingClientRect')
        .mockReturnValue(rect(-200, 500));

      vi.spyOn(card(0), 'getBoundingClientRect').mockReturnValue(rect(40, 50));
      const tops = [130, 130];

      vi.spyOn(card(1), 'getBoundingClientRect')
        .mockImplementation(() => rect(tops.shift() ?? 180, 60));

      press('reopen');
      await findProbeReading('landed', 'placed#2');
      expect(transcript.scrollTop).toBe(550);
    });

    it('the book read again with the seen record moved keeps that record where it was on screen', async () => {
      await mountReview(<Transcript />, { routes: readsAgainAs(r2First) });
      unfold('p1');
      const transcript = transcriptBox();
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));

      vi.spyOn(getElement('.part[data-part="p1"]'), 'getBoundingClientRect')
        .mockReturnValue(rect(-200, 500));

      vi.spyOn(card(0), 'getBoundingClientRect').mockReturnValue(rect(40, 50));
      const seen = card(1);
      const tops = [130, 130];
      vi.spyOn(seen, 'getBoundingClientRect').mockImplementation(() => rect(tops.shift() ?? 180, 60));
      press('reopen');
      await findProbeReading('landed', 'placed#2');
      expect(card(0)).toBe(seen);
      expect(transcript.scrollTop).toBe(550);
    });

    it('a folded part seen at the top stays where it was when the book is read again', async () => {
      await mountReview(<Transcript />);
      const transcript = transcriptBox();
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));
      const tops = [-200, -200];

      vi.spyOn(getElement('.part[data-part="p1"]'), 'getBoundingClientRect')
        .mockImplementation(() => rect(tops.shift() ?? -150, 400));

      press('reopen');
      await findProbeReading('landed', 'placed#2');
      expect(transcript.scrollTop).toBe(550);
    });

    it('the focus is let go when the value it was in is gone after the book is read again', async () => {
      await mountReview(<Transcript />, { routes: readsAgainAs(withoutR2) });
      unfold('p1');
      nameOf(1).focus();
      press('reopen');
      await findProbeReading('landed', 'placed#2');
      expect(document.body.textContent).not.toContain(OLENA);
      expect(document.activeElement).toBe(document.body);
    });

    it('a handed-in document keeps the reader\'s place', async () => {
      const ui = (
        <>
          <Transcript />
          <Handing book={registers()} />
        </>
      );

      await mountReview(ui);
      unfold('p1');
      const transcript = transcriptBox();
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));

      vi.spyOn(getElement('.part[data-part="p1"]'), 'getBoundingClientRect')
        .mockReturnValue(rect(-200, 500));

      vi.spyOn(card(0), 'getBoundingClientRect').mockReturnValue(rect(40, 50));
      const tops = [130, 130];

      vi.spyOn(card(1), 'getBoundingClientRect')
        .mockImplementation(() => rect(tops.shift() ?? 180, 60));

      fireEvent.click(getElement('.probe__hand-in'));
      await findProbeReading('version', 'v7');
      expect(transcript.scrollTop).toBe(550);
    });

    it('the book read again puts the focus back in the value it was in, with its caret', async () => {
      await mountReview(<Transcript />);
      unfold('p1');
      const value = nameOf(1);
      value.focus();
      const range = document.createRange();
      range.setStart(value.firstChild!, 2);
      range.setEnd(value.firstChild!, 4);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      press('reopen');
      await findProbeReading('landed', 'placed#2');
      expect(document.activeElement).toBe(value);
      expect(getSelection()!.toString()).toBe('en');
    });
  });

  it('is written in Ukrainian, whatever the interface language, and nothing can be dropped anywhere in it', async () => {
    await mountReview(<Transcript />);
    expect(transcriptBox()).toHaveAttribute('lang', 'uk');
    expect(fireEvent.drop(getElement('.part__head', getElement('.part[data-part="p1"]')))).toBe(false);
  });

  describe('while an action holds it', () => {
    it('says it is busy and its ticks and statuses cannot be changed, until it is let go', async () => {
      await mountReview(<Transcript />);
      unfold('p1');
      expect(transcriptBox()).toHaveAttribute('aria-busy', 'false');
      press('lock');
      expect(transcriptBox()).toHaveClass('transcript--busy');
      expect(transcriptBox()).toHaveAttribute('aria-busy', 'true');
      expect(tickOf(0)).toBeDisabled();
      expect(getElement('.part__status', getElement('.part[data-part="p1"]'))).toBeDisabled();
      press('unlock');
      expect(tickOf(0)).not.toBeDisabled();
      expect(getElement('.part__status', getElement('.part[data-part="p1"]'))).not.toBeDisabled();
      expect(transcriptBox()).not.toHaveClass('transcript--busy');
    });

    it('the tick the focus is on keeps the focus, but a click does not tick it', async () => {
      const { http } = await mountReview(<Transcript />);
      unfold('p1');
      const tick = tickOf(0);
      tick.focus();
      press('lock');
      expect(tick).not.toBeDisabled();
      fireEvent.click(tick);
      expect(tick).not.toBeChecked();
      expect(http.calls.filter((call) => call.path === '/api/books/a/done')).toEqual([]);
    });

    it('the tick the focus is on stays usable when the window loses the focus', async () => {
      await mountReview(<Transcript />);
      unfold('p1');
      const tick = tickOf(0);
      tick.focus();
      press('lock');
      tick.blur();
      await findProbeReading('locked', 'yes');
      expect(tick).not.toBeDisabled();
    });

    it('the status the focus is on stays usable when the window loses the focus', async () => {
      await mountReview(<Transcript />);
      const status = getElement<HTMLSelectElement>('.part__status', getElement('.part[data-part="p1"]'));
      status.focus();
      press('lock');
      status.blur();
      await findProbeReading('locked', 'yes');
      expect(status).not.toBeDisabled();
    });

    it('a tick drawn while it is held is held too', async () => {
      await mountReview(<Transcript />);
      press('lock');
      unfold('p2');
      expect(tickOf(2)).toBeDisabled();
    });

    it('the tick the focus goes back to after the book is read again under the hold can keep it', async () => {
      const ui = (
        <>
          <Transcript />
          <Handing book={r2MovedToP2()} />
        </>
      );

      await mountReview(ui);
      press('select r2');
      await findProbeReading('record', 'r2');
      tickOf(1).focus();
      press('lock');
      fireEvent.click(getElement('.probe__hand-in'));
      await findProbeReading('version', 'v7');
      const moved = getElement<HTMLInputElement>('.record__tick', getElement('.part[data-part="p2"] .record[data-record="1"]'));
      expect(document.activeElement).toBe(moved);
      expect(moved).not.toBeDisabled();
      expect(tickOf(0)).toBeDisabled();
    });
  });
});
