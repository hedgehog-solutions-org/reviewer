import { act, fireEvent } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Transcript from '@pages/review/components/transcript';
import deferred from '../../../../../support/deferred';
import { allElements, getElement } from '../../../../../support/elements';
import { ok } from '../../../../../support/fake-http';
import mountReview from '../../../../../support/mount-review';
import runningAnimations, { type RunningAnimations } from '../../../../../support/running-animations';
import { press } from '../../../../../support/review-probe';
import { findProbeReading, probeReading } from '../../../../../support/probe-reading';
import tipOf from '../../../../../support/tips';
import { t } from '../../../../../support/words';

const PLACE = 'Lviv';
const TITLES = ['Births', 'p2', 'Blank pages'];
const REFUSED = 'Read-only.';

const section = (part: string) => getElement(`.part[data-part="${part}"]`);

const head = (part: string) => getElement('.part__head', section(part));

const status = (part: string) => getElement<HTMLSelectElement>('.part__status', section(part));

const cards = (part: string) => (
  allElements('.record', section(part)).map((card) => card.dataset.record)
);

const typeInto = () => {
  const value = getElement('.value[data-record="0"][data-key="fields.name"]');
  value.focus();
  value.replaceChildren('Ivan');
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<Part>', () => {
  it('each part is drawn in the book\'s order, named by its title or else its id', async () => {
    await mountReview(<Transcript />);
    expect(allElements('.part__title').map((title) => title.textContent)).toEqual(TITLES);
  });

  it('a heading says the part\'s place, years and how many records are done of how many', async () => {
    await mountReview(<Transcript />, { done: ['r2', 'r3'] });
    expect(getElement('.part__meta', section('p1')).textContent).toBe(`${PLACE} · 1946 · 1 / 2`);
    expect(getElement('.part__meta', section('p2')).textContent).toBe('1 / 1');
  });

  it('a folded part draws no records, and a click on its heading unfolds it and draws them', async () => {
    await mountReview(<Transcript />);
    expect(head('p2')).toHaveAttribute('aria-expanded', 'false');
    expect(head('p2')).not.toHaveClass('part__head--open');
    expect(cards('p2')).toEqual([]);
    fireEvent.click(head('p2'));
    expect(head('p2')).toHaveAttribute('aria-expanded', 'true');
    expect(head('p2')).toHaveClass('part__head--open');
    expect(cards('p2')).toEqual(['2']);
  });

  it('a click on an unfolded part\'s heading folds it again', async () => {
    await mountReview(<Transcript />);
    fireEvent.click(head('p1'));
    fireEvent.click(head('p1'));
    expect(cards('p1')).toEqual([]);
    expect(probeReading('open')).toBe('');
  });

  it('a heading can be reached with the keyboard, and Enter or Space on it folds or unfolds its part', async () => {
    await mountReview(<Transcript />);
    expect(head('p1')).toHaveAttribute('role', 'button');
    expect(head('p1')).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(head('p1'), { key: 'Enter' });
    expect(cards('p1')).toEqual(['0', '1']);
    fireEvent.keyDown(head('p1'), { key: ' ' });
    expect(cards('p1')).toEqual([]);
  });

  it('a click on a part\'s status does not fold or unfold it', async () => {
    await mountReview(<Transcript />);
    fireEvent.click(status('p1'));
    expect(cards('p1')).toEqual([]);
  });

  it('a part with no records says so', async () => {
    await mountReview(<Transcript />);
    fireEvent.click(head('p3'));
    expect(getElement('.part__empty', section('p3')).textContent).toBe(t('partEmpty'));
  });

  it('folding a part keeps its heading where it was on screen', async () => {
    await mountReview(<Transcript />);
    fireEvent.click(head('p1'));
    const transcript = getElement('.transcript');
    transcript.scrollTop = 400;
    const tops = [120, 40];

    vi.spyOn(head('p1'), 'getBoundingClientRect')
      .mockImplementation(() => DOMRect.fromRect({ y: tops.shift() ?? 40, height: 30 }));

    fireEvent.click(head('p1'));
    expect(transcript.scrollTop).toBe(320);
  });

  describe('folded or unfolded where that is animated', () => {
    let animations: RunningAnimations;

    const body = (part: string) => getElement('.part__body', section(part));

    beforeEach(() => {
      animations = runningAnimations((element) => element.matches('.part__body'));
    });

    afterEach(async () => {
      await animations.end();
      animations.remove();
    });

    it('a part unfolded from its heading is marked as unfolding until the animation ends', async () => {
      await mountReview(<Transcript />);
      fireEvent.click(head('p2'));
      expect(cards('p2')).toEqual(['2']);
      expect(body('p2')).toHaveClass('part__body--unfolding');
      await animations.end();
      expect(body('p2')).toHaveClass('part__body', { exact: true });
      expect(cards('p2')).toEqual(['2']);
    });

    it('a part folded from its heading keeps its records, out of reach, until the animation ends', async () => {
      await mountReview(<Transcript />);
      fireEvent.click(head('p1'));
      await animations.end();
      fireEvent.click(head('p1'));
      expect(head('p1')).toHaveAttribute('aria-expanded', 'false');
      expect(cards('p1')).toEqual(['0', '1']);
      expect(body('p1')).toHaveClass('part__body--folding');
      expect(body('p1')).toHaveAttribute('inert');
      expect(body('p1')).not.toHaveAttribute('hidden');
      await animations.end();
      expect(cards('p1')).toEqual([]);
      expect(body('p1')).toHaveAttribute('hidden');
      expect(body('p1')).not.toHaveAttribute('inert');
    });

    it('a part unfolded again while it folds is there at once, within reach', async () => {
      await mountReview(<Transcript />);
      fireEvent.click(head('p1'));
      fireEvent.click(head('p1'));
      fireEvent.click(head('p1'));
      expect(head('p1')).toHaveAttribute('aria-expanded', 'true');
      expect(cards('p1')).toEqual(['0', '1']);
      expect(body('p1')).not.toHaveClass('part__body--folding');
      expect(body('p1')).not.toHaveAttribute('inert');
    });

    it('a record chosen in a part while it unfolds ends the unfolding at once', async () => {
      await mountReview(<Transcript />);
      fireEvent.click(head('p2'));
      expect(body('p2')).toHaveClass('part__body--unfolding');
      fireEvent.mouseDown(getElement('.record', section('p2')));
      expect(body('p2')).toHaveClass('part__body', { exact: true });
    });

    it('as a fold starts, the scroll takes back what the fold cut off above what is in sight', async () => {
      await mountReview(<Transcript />);
      fireEvent.click(head('p1'));
      await animations.end();
      const transcript = getElement('.transcript');
      const records = getElement('.part__records', body('p1'));
      transcript.scrollTop = 400;
      const rect = (y: number, height: number) => () => DOMRect.fromRect({ y, height });
      vi.spyOn(transcript, 'getBoundingClientRect').mockImplementation(rect(100, 500));
      vi.spyOn(head('p1'), 'getBoundingClientRect').mockImplementation(rect(100, 44));
      vi.spyOn(body('p1'), 'getBoundingClientRect').mockImplementation(rect(-156, 2000));
      vi.spyOn(records, 'getBoundingClientRect').mockImplementation(rect(-156, 456));
      fireEvent.click(head('p1'));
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
    it('the status choice shows each part\'s status and what each one means, and choosing one sends it for the part', async () => {
      const { http } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': ok({ version: 'v2' }) },
      });

      expect(status('p1').value).toBe('draft');
      expect(tipOf(status('p1'))).toBe(t('statusTitle'));
      expect(status('p1')).toHaveAccessibleName(t('statusTitle'));

      expect(allElements('option', status('p1')).map((option) => option.textContent))
        .toEqual([t('draft'), t('done')]);

      expect(status('p2').value).toBe('done');
      expect(status('p2')).toHaveClass('part__status--done');
      expect(status('p1')).not.toHaveClass('part__status--done');
      fireEvent.change(status('p1'), { target: { value: 'done' } });
      await findProbeReading('status p1', 'done');
      expect(http.calls.at(-1)?.body).toEqual({ version: 'v1', part: 'p1', status: 'done' });
      expect(status('p1')).toHaveClass('part__status--done');
    });

    it('a status the server refuses shows the old status again', async () => {
      await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': { status: 403, payload: { error: REFUSED } } },
      });

      fireEvent.change(status('p1'), { target: { value: 'done' } });
      await findProbeReading('redrawn', '1');
      expect(status('p1').value).toBe('draft');
    });

    it('a status waiting for its answer stays chosen when its part is drawn again meanwhile', async () => {
      const answer = deferred<RawAnswer>();

      await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': () => answer.promise },
      });

      fireEvent.change(status('p1'), { target: { value: 'done' } });
      press('select r2');
      await findProbeReading('record', 'r2');
      expect(status('p1').value).toBe('done');
      await act(async () => answer.resolve(ok({ version: 'v2' })));
      await findProbeReading('status p1', 'done');
    });

    it('a status shows what the book says after it is read again', async () => {
      await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a/status': ok({ version: 'v2' }) },
      });

      fireEvent.change(status('p1'), { target: { value: 'done' } });
      await findProbeReading('status p1', 'done');
      press('reopen');
      await findProbeReading('status p1', '-');
      expect(status('p1').value).toBe('draft');
    });

    it('a status is sent once the value left pending for it is saved', async () => {
      const { http } = await mountReview(<Transcript />, {
        routes: {
          'PUT /api/books/a': ok({ version: 'v2' }),
          'PUT /api/books/a/status': ok({ version: 'v3' }),
        },
      });

      fireEvent.click(head('p1'));
      typeInto();
      fireEvent.change(status('p1'), { target: { value: 'done' } });
      await findProbeReading('status p1', 'done');
      const writes = http.calls.filter((call) => call.method === 'PUT');
      expect(writes.map((call) => call.path)).toEqual(['/api/books/a', '/api/books/a/status']);
      expect(writes[1]?.body).toEqual({ version: 'v2', part: 'p1', status: 'done' });
    });

    it('a status is not sent when the value pending for it is refused, and goes back', async () => {
      const { http } = await mountReview(<Transcript />, {
        routes: { 'PUT /api/books/a': { status: 403, payload: { error: REFUSED } } },
      });

      fireEvent.click(head('p1'));
      typeInto();
      fireEvent.change(status('p1'), { target: { value: 'done' } });
      await findProbeReading('notice', `${t('notSaved', { reason: REFUSED })} (error)`);
      expect(status('p1').value).toBe('draft');
      expect(http.calls.map((call) => call.path)).not.toContain('/api/books/a/status');
    });
  });
});
