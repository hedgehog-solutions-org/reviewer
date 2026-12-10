import { fireEvent, screen, waitFor } from '@testing-library/preact';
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
import fakeHttp, { ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { noParts, registers } from '../../../../support/registers';
import renderApp from '../../../../support/render-app';
import { ReviewProviders, press } from '../../../../support/review-probe';

const transcriptOf = (container: Element) => container.querySelector<HTMLElement>('.transcript')!;

const card = (container: Element, index: number) => (
  container.querySelector<HTMLElement>(`.record[data-record="${index}"]`)!
);

const unfold = (container: Element, part: string) => {
  fireEvent.click(container.querySelector(`.part[data-part="${part}"] .part__head`)!);
};

const rect = (top: number, height: number) => DOMRect.fromRect({ y: top, height });

const bare = <ReviewProviders><EditingProvider><Transcript /></EditingProvider></ReviewProviders>;

const tickOf = (container: Element, index: number) => (
  card(container, index).querySelector<HTMLInputElement>('.record__tick')!
);

const Handing = ({ book }: { book: Book }) => {
  const { takeDocument } = useReview();

  return <button type="button" onClick={() => takeDocument('a', book, 'v7')}>hand in</button>;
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

describe('the transcript', () => {
  describe('with nothing to draw', () => {
    it('says it is opening, over the shape of a book\'s parts, until the first book is on the page', async () => {
      const book = deferred<RawAnswer>();

      const http = fakeHttp({
        'GET /api/books': ok([entry('a')]),
        'GET /api/books/a': () => book.promise,
      });

      const { container } = renderApp(bare, { http, state: reviewingAppState() });
      expect(screen.getByRole('status')).toHaveTextContent('Opening…');
      expect(screen.getByRole('status')).toHaveClass('skeleton', 'transcript__skeleton');
      expect(screen.getByRole('status').closest('[aria-busy="true"]')).toBeNull();
      expect(screen.getByRole('status')).toHaveTextContent('Opening…');
      expect(screen.getByText('Opening…')).toHaveAttribute('lang', 'en');
      expect(transcriptOf(container)).toHaveAttribute('lang', 'uk');
      book.resolve(ok(payload(registers())));
      await waitFor(() => expect(container.querySelector('.part')).not.toBeNull());
      expect(screen.queryByRole('status')).toBeNull();
      expect(transcriptOf(container)).toHaveAttribute('aria-busy', 'false');
    });

    it('draws nothing once it is known that no book comes', async () => {
      const http = fakeHttp({
        'GET /api/books': ok([entry('a')]),
        'GET /api/books/a': { status: 500, payload: { error: 'broken' } },
      });

      const { container } = renderApp(bare, { http, state: reviewingAppState() });
      await waitFor(() => expect(transcriptOf(container)).toBeEmptyDOMElement());
      expect(transcriptOf(container)).toHaveAttribute('aria-busy', 'false');
    });

    it('a folder with no usable book says so', async () => {
      const http = fakeHttp({ 'GET /api/books': ok([]) });
      renderApp(bare, { http, state: reviewingAppState() });
      expect(await screen.findByText(/No transcript could be opened/)).toHaveClass('transcript__empty');
    });

    it('a book with no parts says it has no records', async () => {
      await mountReview(<Transcript />, { book: noParts() });
      expect(screen.getByText('This book has no records.')).toHaveClass('transcript__empty');
    });
  });

  it('is written in Ukrainian, whatever the interface language', async () => {
    const { container } = await mountReview(<Transcript />);
    expect(transcriptOf(container)).toHaveAttribute('lang', 'uk');
  });

  describe('where the reader is', () => {
    it('a book opened afresh is shown from its top', async () => {
      const { container } = await mountReview(<Transcript />);
      transcriptOf(container).scrollTop = 300;
      press('open b');
      await screen.findByText('book: b at 1');
      expect(transcriptOf(container).scrollTop).toBe(0);
    });

    it('the remembered record is scrolled to the top when the folder is entered', async () => {
      const { container } = await mountReview(<Transcript />, {
        state: reviewingAppState({ position: { book: 'a', record: 'r3' } }),
      });

      await screen.findByText('revealed: 2#1');
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });

      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts)
        .toEqual([card(container, 2)]);
    });

    it('the book read again keeps the record seen at the top where it was on screen', async () => {
      const { container } = await mountReview(<Transcript />);
      unfold(container, 'p1');
      const transcript = transcriptOf(container);
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));

      vi.spyOn(container.querySelector('.part[data-part="p1"]')!, 'getBoundingClientRect')
        .mockReturnValue(rect(-200, 500));

      vi.spyOn(card(container, 0), 'getBoundingClientRect').mockReturnValue(rect(40, 50));
      const tops = [130, 130];

      vi.spyOn(card(container, 1), 'getBoundingClientRect')
        .mockImplementation(() => rect(tops.shift() ?? 180, 60));

      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(transcript.scrollTop).toBe(550);
    });

    it('the book read again with the seen record moved keeps that record where it was on screen', async () => {
      const { container } = await mountReview(<Transcript />, { routes: readsAgainAs(r2First) });
      unfold(container, 'p1');
      const transcript = transcriptOf(container);
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));

      vi.spyOn(container.querySelector('.part[data-part="p1"]')!, 'getBoundingClientRect')
        .mockReturnValue(rect(-200, 500));

      vi.spyOn(card(container, 0), 'getBoundingClientRect').mockReturnValue(rect(40, 50));
      const seen = card(container, 1);
      const tops = [130, 130];
      vi.spyOn(seen, 'getBoundingClientRect').mockImplementation(() => rect(tops.shift() ?? 180, 60));
      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(card(container, 0)).toBe(seen);
      expect(transcript.scrollTop).toBe(550);
    });

    it('a folded part seen at the top stays where it was when the book is read again', async () => {
      const { container } = await mountReview(<Transcript />);
      const transcript = transcriptOf(container);
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));
      const tops = [-200, -200];

      vi.spyOn(container.querySelector('.part[data-part="p1"]')!, 'getBoundingClientRect')
        .mockImplementation(() => rect(tops.shift() ?? -150, 400));

      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(transcript.scrollTop).toBe(550);
    });

    it('the focus is let go when the value it was in is gone after the book is read again', async () => {
      const { container } = await mountReview(<Transcript />, { routes: readsAgainAs(withoutR2) });
      unfold(container, 'p1');
      card(container, 1).querySelector<HTMLElement>('.value[data-key="fields.name"]')!.focus();
      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(container.textContent).not.toContain('Olena');
      expect(document.activeElement).toBe(document.body);
    });

    it('a handed-in document keeps the reader\'s place', async () => {
      const ui = (
        <>
          <Transcript />
          <Handing book={registers()} />
        </>
      );

      const { container } = await mountReview(ui);
      unfold(container, 'p1');
      const transcript = transcriptOf(container);
      transcript.scrollTop = 500;
      vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue(rect(100, 600));

      vi.spyOn(container.querySelector('.part[data-part="p1"]')!, 'getBoundingClientRect')
        .mockReturnValue(rect(-200, 500));

      vi.spyOn(card(container, 0), 'getBoundingClientRect').mockReturnValue(rect(40, 50));
      const tops = [130, 130];

      vi.spyOn(card(container, 1), 'getBoundingClientRect')
        .mockImplementation(() => rect(tops.shift() ?? 180, 60));

      fireEvent.click(screen.getByRole('button', { name: 'hand in' }));
      await screen.findByText('version: v7');
      expect(transcript.scrollTop).toBe(550);
    });

    it('the book read again puts the focus back in the value it was in, with its caret', async () => {
      const { container } = await mountReview(<Transcript />);
      unfold(container, 'p1');
      const value = card(container, 1).querySelector<HTMLElement>('.value[data-key="fields.name"]')!;
      value.focus();
      const range = document.createRange();
      range.setStart(value.firstChild!, 2);
      range.setEnd(value.firstChild!, 4);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      press('reopen');
      await screen.findByText(/landed: placed#2/);
      expect(document.activeElement).toBe(value);
      expect(getSelection()!.toString()).toBe('en');
    });
  });

  it('nothing can be dropped anywhere in it', async () => {
    const { container } = await mountReview(<Transcript />);
    expect(fireEvent.drop(container.querySelector('.part__head')!)).toBe(false);
  });

  describe('while an action holds it', () => {
    it('says it is busy', async () => {
      const { container } = await mountReview(<Transcript />);
      expect(transcriptOf(container)).toHaveAttribute('aria-busy', 'false');
      press('lock');
      expect(transcriptOf(container)).toHaveClass('transcript--busy');
      expect(transcriptOf(container)).toHaveAttribute('aria-busy', 'true');
    });

    it('its ticks and statuses cannot be changed', async () => {
      const { container } = await mountReview(<Transcript />);
      unfold(container, 'p1');
      press('lock');
      expect(card(container, 0).querySelector('.record__tick')).toBeDisabled();
      expect(container.querySelector('.part__status')).toBeDisabled();
    });

    it('the tick the focus is on keeps the focus, but a click does not tick it', async () => {
      const { container, http } = await mountReview(<Transcript />);
      unfold(container, 'p1');
      const tick = card(container, 0).querySelector<HTMLInputElement>('.record__tick')!;
      tick.focus();
      press('lock');
      expect(tick).not.toBeDisabled();
      fireEvent.click(tick);
      expect(tick).not.toBeChecked();
      expect(http.calls.filter((call) => call.path === '/api/books/a/done')).toEqual([]);
    });

    it('the tick the focus is on stays usable when the window loses the focus', async () => {
      const { container } = await mountReview(<Transcript />);
      unfold(container, 'p1');
      const tick = tickOf(container, 0);
      tick.focus();
      press('lock');
      tick.blur();
      await screen.findByText('locked: yes');
      expect(tick).not.toBeDisabled();
    });

    it('the status the focus is on stays usable when the window loses the focus', async () => {
      const { container } = await mountReview(<Transcript />);
      const status = container.querySelector<HTMLSelectElement>('.part__status')!;
      status.focus();
      press('lock');
      status.blur();
      await screen.findByText('locked: yes');
      expect(status).not.toBeDisabled();
    });

    it('a tick drawn while it is held is held too', async () => {
      const { container } = await mountReview(<Transcript />);
      press('lock');
      unfold(container, 'p2');
      expect(tickOf(container, 2)).toBeDisabled();
    });

    it('the tick the focus goes back to after the book is read again under the hold can keep it', async () => {
      const ui = (
        <>
          <Transcript />
          <Handing book={r2MovedToP2()} />
        </>
      );

      const { container } = await mountReview(ui);
      press('select r2');
      await screen.findByText('record: r2');
      tickOf(container, 1).focus();
      press('lock');
      fireEvent.click(screen.getByRole('button', { name: 'hand in' }));
      await screen.findByText('version: v7');
      const moved = container.querySelector<HTMLInputElement>('.part[data-part="p2"] .record[data-record="1"] .record__tick')!;
      expect(document.activeElement).toBe(moved);
      expect(moved).not.toBeDisabled();
      expect(tickOf(container, 0)).toBeDisabled();
    });

    it('its ticks and statuses can be changed again once it is let go', async () => {
      const { container } = await mountReview(<Transcript />);
      unfold(container, 'p1');
      press('lock');
      press('unlock');
      expect(card(container, 0).querySelector('.record__tick')).not.toBeDisabled();
      expect(transcriptOf(container)).not.toHaveClass('transcript--busy');
    });
  });
});
