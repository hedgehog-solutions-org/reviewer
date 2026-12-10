import {
  act, fireEvent, screen, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Transcript from '@pages/review/components/transcript';
import deferred from '../../../../../support/deferred';
import { ok } from '../../../../../support/fake-http';
import mountReview from '../../../../../support/mount-review';
import runningAnimations, { type RunningAnimations } from '../../../../../support/running-animations';
import { press } from '../../../../../support/review-probe';
import { tipOf } from '../../../../../support/tips';

const section = (container: Element, part: string) => (
  container.querySelector<HTMLElement>(`.part[data-part="${part}"]`)!
);

const head = (container: Element, part: string) => (
  section(container, part).querySelector<HTMLElement>('.part__head')!
);

const status = (container: Element, part: string) => (
  within(section(container, part)).getByRole<HTMLSelectElement>('combobox')
);

const cards = (container: Element, part: string) => (
  [...section(container, part).querySelectorAll<HTMLElement>('.record')]
    .map((card) => card.dataset.record)
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a part of the transcript', () => {
  it('each part is drawn in the book\'s order, named by its title or else its id', async () => {
    const { container } = await mountReview(<Transcript />);

    expect([...container.querySelectorAll('.part__title')].map((title) => title.textContent))
      .toEqual(['Births', 'p2', 'Blank pages']);
  });

  it('a heading says the part\'s place, years and how many records are done of how many', async () => {
    const { container } = await mountReview(<Transcript />, { done: ['r2', 'r3'] });
    expect(section(container, 'p1').querySelector('.part__meta')).toHaveTextContent('Lviv · 1946 · 1 / 2');
    expect(section(container, 'p2').querySelector('.part__meta')).toHaveTextContent('1 / 1');
  });

  it('a folded part draws no records', async () => {
    const { container } = await mountReview(<Transcript />);
    expect(head(container, 'p1')).toHaveAttribute('aria-expanded', 'false');
    expect(head(container, 'p1')).not.toHaveClass('part__head--open');
    expect(cards(container, 'p1')).toEqual([]);
  });

  it('a click on a folded part\'s heading unfolds it and draws its records', async () => {
    const { container } = await mountReview(<Transcript />);
    fireEvent.click(head(container, 'p2'));
    expect(head(container, 'p2')).toHaveAttribute('aria-expanded', 'true');
    expect(head(container, 'p2')).toHaveClass('part__head--open');
    expect(cards(container, 'p2')).toEqual(['2']);
  });

  it('a click on an unfolded part\'s heading folds it again', async () => {
    const { container } = await mountReview(<Transcript />);
    fireEvent.click(head(container, 'p1'));
    fireEvent.click(head(container, 'p1'));
    expect(cards(container, 'p1')).toEqual([]);
    expect(screen.getByText('open:')).toBeInTheDocument();
  });

  it('Enter or Space on a part\'s heading folds or unfolds it', async () => {
    const { container } = await mountReview(<Transcript />);
    fireEvent.keyDown(head(container, 'p1'), { key: 'Enter' });
    expect(cards(container, 'p1')).toEqual(['0', '1']);
    fireEvent.keyDown(head(container, 'p1'), { key: ' ' });
    expect(cards(container, 'p1')).toEqual([]);
  });

  it('a heading can be reached with the keyboard', async () => {
    const { container } = await mountReview(<Transcript />);
    expect(head(container, 'p1')).toHaveAttribute('role', 'button');
    expect(head(container, 'p1')).toHaveAttribute('tabindex', '0');
  });

  it('a click on a part\'s status does not fold or unfold it', async () => {
    const { container } = await mountReview(<Transcript />);
    fireEvent.click(status(container, 'p1'));
    expect(cards(container, 'p1')).toEqual([]);
  });

  it('a part with no records says so', async () => {
    const { container } = await mountReview(<Transcript />);
    fireEvent.click(head(container, 'p3'));
    expect(within(section(container, 'p3')).getByText('No records in this part.')).toHaveClass('part__empty');
  });

  it('folding a part keeps its heading where it was on screen', async () => {
    const { container } = await mountReview(<Transcript />);
    fireEvent.click(head(container, 'p1'));
    const transcript = container.querySelector<HTMLElement>('.transcript')!;
    transcript.scrollTop = 400;
    const tops = [120, 40];

    vi.spyOn(head(container, 'p1'), 'getBoundingClientRect')
      .mockImplementation(() => DOMRect.fromRect({ y: tops.shift() ?? 40, height: 30 }));

    fireEvent.click(head(container, 'p1'));
    expect(transcript.scrollTop).toBe(320);
  });

  describe('folded or unfolded where that is animated', () => {
    let animations: RunningAnimations;

    const body = (container: Element, part: string) => (
      section(container, part).querySelector<HTMLElement>('.part__body')!
    );

    beforeEach(() => {
      animations = runningAnimations((element) => element.matches('.part__body'));
    });

    afterEach(async () => {
      await animations.end();
      animations.remove();
    });

    it('a part unfolded from its heading is marked as unfolding until the animation ends', async () => {
      const { container } = await mountReview(<Transcript />);
      fireEvent.click(head(container, 'p2'));
      expect(cards(container, 'p2')).toEqual(['2']);
      expect(body(container, 'p2')).toHaveClass('part__body--unfolding');
      await animations.end();
      expect(body(container, 'p2')).toHaveClass('part__body', { exact: true });
      expect(cards(container, 'p2')).toEqual(['2']);
    });

    it('a part folded from its heading keeps its records, out of reach, until the animation ends', async () => {
      const { container } = await mountReview(<Transcript />);
      fireEvent.click(head(container, 'p1'));
      await animations.end();
      fireEvent.click(head(container, 'p1'));
      expect(head(container, 'p1')).toHaveAttribute('aria-expanded', 'false');
      expect(cards(container, 'p1')).toEqual(['0', '1']);
      expect(body(container, 'p1')).toHaveClass('part__body--folding');
      expect(body(container, 'p1')).toHaveAttribute('inert');
      expect(body(container, 'p1')).not.toHaveAttribute('hidden');
      await animations.end();
      expect(cards(container, 'p1')).toEqual([]);
      expect(body(container, 'p1')).toHaveAttribute('hidden');
      expect(body(container, 'p1')).not.toHaveAttribute('inert');
    });

    it('a part unfolded again while it folds is there at once, within reach', async () => {
      const { container } = await mountReview(<Transcript />);
      fireEvent.click(head(container, 'p1'));
      fireEvent.click(head(container, 'p1'));
      fireEvent.click(head(container, 'p1'));
      expect(head(container, 'p1')).toHaveAttribute('aria-expanded', 'true');
      expect(cards(container, 'p1')).toEqual(['0', '1']);
      expect(body(container, 'p1')).not.toHaveClass('part__body--folding');
      expect(body(container, 'p1')).not.toHaveAttribute('inert');
    });

    it('a record chosen in a part while it unfolds ends the unfolding at once', async () => {
      const { container } = await mountReview(<Transcript />);
      fireEvent.click(head(container, 'p2'));
      expect(body(container, 'p2')).toHaveClass('part__body--unfolding');
      fireEvent.mouseDown(section(container, 'p2').querySelector('.record')!);
      expect(body(container, 'p2')).toHaveClass('part__body', { exact: true });
    });

    it('as a fold starts, the scroll takes back what the fold cut off above what is in sight', async () => {
      const { container } = await mountReview(<Transcript />);
      fireEvent.click(head(container, 'p1'));
      await animations.end();
      const transcript = container.querySelector<HTMLElement>('.transcript')!;
      const records = body(container, 'p1').querySelector<HTMLElement>('.part__records')!;
      transcript.scrollTop = 400;
      const rect = (y: number, height: number) => () => DOMRect.fromRect({ y, height });
      vi.spyOn(transcript, 'getBoundingClientRect').mockImplementation(rect(100, 500));
      vi.spyOn(head(container, 'p1'), 'getBoundingClientRect').mockImplementation(rect(100, 44));
      vi.spyOn(body(container, 'p1'), 'getBoundingClientRect').mockImplementation(rect(-156, 2000));
      vi.spyOn(records, 'getBoundingClientRect').mockImplementation(rect(-156, 456));
      fireEvent.click(head(container, 'p1'));
      expect(records.style.getPropertyValue('--part-room')).toBe('456px');
      expect(records.style.getPropertyValue('--part-skipped')).toBe('300px');
      expect(records.scrollTop).toBe(0);
      expect(transcript.scrollTop).toBe(100);
      await animations.end();
      expect(records.style.getPropertyValue('--part-room')).toBe('');
      expect(records.style.getPropertyValue('--part-skipped')).toBe('');
      expect(transcript.scrollTop).toBe(100);
    });
  });

  describe('its status', () => {
    it('the status choice shows the part\'s status, with what each one means', async () => {
      const { container } = await mountReview(<Transcript />);
      expect(status(container, 'p1').value).toBe('draft');

      expect(tipOf(status(container, 'p1'))).toBe(
        'Draft: not yet checked by a person. Done: this part is checked against the scans.',
      );

      expect(within(status(container, 'p1')).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['Draft', 'Done']);
    });

    it('a part that is done shows its status green', async () => {
      const { container } = await mountReview(<Transcript />);
      expect(status(container, 'p2').value).toBe('done');
      expect(status(container, 'p2')).toHaveClass('part__status--done');
      expect(status(container, 'p1')).not.toHaveClass('part__status--done');
    });

    it('choosing a status sends it for the part', async () => {
      const { container, http } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': ok({ version: 'v2' }) },
      });

      fireEvent.change(status(container, 'p1'), { target: { value: 'done' } });
      expect(await screen.findByText('status p1: done')).toBeInTheDocument();
      expect(http.calls.at(-1)?.body).toEqual({ version: 'v1', part: 'p1', status: 'done' });
      expect(status(container, 'p1')).toHaveClass('part__status--done');
    });

    it('a status the server refuses shows the old status again', async () => {
      const { container } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': { status: 403, payload: { error: 'Read-only.' } } },
      });

      fireEvent.change(status(container, 'p1'), { target: { value: 'done' } });
      expect(await screen.findByText('redrawn: 1')).toBeInTheDocument();
      expect(status(container, 'p1').value).toBe('draft');
    });

    it('a status waiting for its answer stays chosen when its part is drawn again meanwhile', async () => {
      const answer = deferred<RawAnswer>();

      const { container } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': () => answer.promise },
      });

      fireEvent.change(status(container, 'p1'), { target: { value: 'done' } });
      press('select r2');
      await screen.findByText('record: r2');
      expect(status(container, 'p1').value).toBe('done');
      await act(async () => answer.resolve(ok({ version: 'v2' })));
      expect(await screen.findByText('status p1: done')).toBeInTheDocument();
    });

    it('a status shows what the book says after it is read again', async () => {
      const { container } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': ok({ version: 'v2' }) },
      });

      fireEvent.change(status(container, 'p1'), { target: { value: 'done' } });
      await screen.findByText('status p1: done');
      press('reopen');
      await screen.findByText('status p1: -');
      expect(status(container, 'p1').value).toBe('draft');
    });

    it('a status is sent once the value left pending for it is saved', async () => {
      const { container, http } = await mountReview(<Transcript />, {
        routes: {
          'PUT /api/books/a': ok({ version: 'v2' }),
          'PUT /api/books/a/status': ok({ version: 'v3' }),
        },
      });

      fireEvent.click(head(container, 'p1'));
      const value = container.querySelector<HTMLElement>('.value[data-record="0"][data-key="fields.name"]')!;
      value.focus();
      value.replaceChildren('Ivan');
      fireEvent.change(status(container, 'p1'), { target: { value: 'done' } });
      expect(await screen.findByText('status p1: done')).toBeInTheDocument();
      const writes = http.calls.filter((call) => call.method === 'PUT');
      expect(writes.map((call) => call.path)).toEqual(['/api/books/a', '/api/books/a/status']);
      expect(writes[1]?.body).toEqual({ version: 'v2', part: 'p1', status: 'done' });
    });

    it('a status is not sent when the value pending for it is refused, and goes back', async () => {
      const { container, http } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a': { status: 403, payload: { error: 'Read-only.' } } },
      });

      fireEvent.click(head(container, 'p1'));
      const value = container.querySelector<HTMLElement>('.value[data-record="0"][data-key="fields.name"]')!;
      value.focus();
      value.replaceChildren('Ivan');
      fireEvent.change(status(container, 'p1'), { target: { value: 'done' } });
      expect(await screen.findByText('notice: Not saved: Read-only. (error)')).toBeInTheDocument();
      expect(status(container, 'p1').value).toBe('draft');
      expect(http.calls.map((call) => call.path)).not.toContain('/api/books/a/status');
    });
  });
});
