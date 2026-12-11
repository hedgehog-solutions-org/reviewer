import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import en from '@i18n/en';
import ReviewPage from '@pages/review';
import Transcript from '@pages/review/components/transcript';
import { reviewingAppState } from '../../../../../support/app-state';
import deferred from '../../../../../support/deferred';
import { allElements, getElement, queryElement } from '../../../../../support/elements';
import { entry, payload } from '../../../../../support/books';
import fakeHttp, { ok } from '../../../../../support/fake-http';
import mountReview from '../../../../../support/mount-review';
import { findProbeReading, probeReading } from '../../../../../support/probe-reading';
import { registers } from '../../../../../support/registers';
import renderApp from '../../../../../support/render-app';
import { press } from '../../../../../support/review-probe';
import tipOf from '../../../../../support/tips';
import { t } from '../../../../../support/words';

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

const NUMERO = '№';
const DATE = '2 Jan';
const NAME_LABEL = 'Name';
const FATHER_LABEL = 'Father';
const REFUSED = 'Disk full.';

const unfold = (part: string) => {
  fireEvent.click(getElement(`.part[data-part="${part}"] .part__head`));
};

const card = (index: number) => getElement(`.record[data-record="${index}"]`);

const tick = (index: number) => getElement<HTMLInputElement>('.record__tick', card(index));

const unfolded = async () => {
  const mounted = await mountReview(<Transcript />);
  unfold('p1');
  unfold('p2');

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<Record>', () => {
  it('its head shows its number and date as values, then its type; an empty value shows what it is for, and the type other shows none', async () => {
    await unfolded();
    const head = getElement('.record__head', card(0));
    expect(head.textContent).toBe(`${NUMERO} 1 · ${DATE} · ${en.types.birth}`);
    expect(getElement('.value[data-key="no"]', head).textContent).toBe('1');
    expect(getElement('.value[data-key="date"]', head).textContent).toBe(DATE);
    const date = getElement('.value[data-key="date"]', card(1));
    expect(date).toBeEmptyDOMElement();
    expect(date).toHaveAttribute('data-placeholder', t('date'));
    expect(getElement('.value[data-key="no"]', card(1))).toHaveAttribute('data-placeholder', t('no'));
    expect(getElement('.record__head', card(1)).textContent).toBe(`${NUMERO} 2 · `);
  });

  it('the first field is the main line, named only by its placeholder; the others are lines labelled with their names, an empty one showing a dash', async () => {
    await unfolded();
    const [main] = allElements('.record__line', card(0));
    expect(main).toHaveClass('record__line--main');
    expect(queryElement('.record__label', main)).toBeNull();
    expect(getElement('.value', main)).toHaveAttribute('data-key', 'fields.name');
    expect(getElement('.value', main)).toHaveAttribute('data-placeholder', NAME_LABEL);
    const [, other] = allElements('.record__line', card(1));
    expect(other).not.toHaveClass('record__line--main');
    expect(getElement('.record__label', other).textContent).toBe(`${FATHER_LABEL}: `);
    expect(getElement('.value', other)).toHaveAttribute('data-placeholder', '—');
    expect(getElement('.value', other)).toBeEmptyDOMElement();
  });

  it('a done record is ticked and greyed', async () => {
    await mountReview(<Transcript />, { done: ['r2'] });
    unfold('p1');
    expect(tick(1)).toBeChecked();
    expect(card(1)).toHaveClass('record--done');
    expect(tick(0)).not.toBeChecked();
    expect(card(0)).not.toHaveClass('record--done');
  });

  it('ticking a record, whose tick says what it means, sends it as done, and it is greyed when the server keeps it', async () => {
    const { http } = await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': ok({ done: ['r1'] }) },
    });

    unfold('p1');
    const label = getElement('.record__done', card(0));
    expect(label.textContent).toBe(t('done'));
    expect(tipOf(label)).toBe(t('doneTitle'));
    expect(tick(0)).toHaveAccessibleName(t('done'));
    fireEvent.click(tick(0));
    await findProbeReading('done', 'r1');
    expect(http.calls.at(-1)?.body).toEqual({ record: 'r1', done: true });
    expect(card(0)).toHaveClass('record--done');
  });

  it('a tick the server refuses is shown unticked again', async () => {
    await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': { status: 500, payload: { error: REFUSED } } },
    });

    unfold('p1');
    fireEvent.click(tick(0));
    await findProbeReading('redrawn', '1');
    expect(tick(0)).not.toBeChecked();
  });

  it('a tick waiting for its answer stays ticked when its card is drawn again meanwhile', async () => {
    const answer = deferred<RawAnswer>();

    await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': () => answer.promise },
    });

    unfold('p1');
    fireEvent.click(tick(1));
    press('select r2');
    await findProbeReading('record', 'r2');
    press('select r1');
    await findProbeReading('record', 'r1');
    expect(card(1)).not.toHaveClass('record--selected');
    expect(tick(1)).toBeChecked();
    await act(async () => answer.resolve(ok({ done: ['r2'] })));
    await findProbeReading('done', 'r2');
    expect(tick(1)).toBeChecked();
  });

  it('a tick shows what the book says after it is read again', async () => {
    let reads = 0;

    await mountReview(<Transcript />, {
      routes: {
        'PUT /api/books/a/done': ok({ done: ['r1'] }),
        'GET /api/books/a': () => {
          reads += 1;

          return ok(payload(registers(), { version: `v${reads}` }));
        },
      },
    });

    unfold('p1');
    fireEvent.click(tick(0));
    await findProbeReading('done', 'r1');
    press('reopen');
    await findProbeReading('version', 'v2');
    expect(probeReading('done')).toBe('');
    expect(tick(0)).not.toBeChecked();
  });

  it('a record ticked as done moves the transcript down by one card, the next under the eyes', async () => {
    await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': ok({ done: ['r1'] }) },
    });

    unfold('p1');
    vi.spyOn(card(0), 'offsetTop', 'get').mockReturnValue(100);
    vi.spyOn(card(1), 'offsetTop', 'get').mockReturnValue(260);
    fireEvent.click(tick(0));
    await findProbeReading('record', 'r2');
    expect(vi.mocked(Element.prototype.scrollBy).mock.contexts).toEqual([getElement('.transcript')]);
    expect(Element.prototype.scrollBy).toHaveBeenCalledWith({ top: 160, behavior: 'smooth' });
  });

  it('unticking a record does not move the transcript', async () => {
    await mountReview(<Transcript />, {
      done: ['r1'],
      routes: { 'PUT /api/books/a/done': ok({ done: [] }) },
    });

    unfold('p1');
    fireEvent.click(tick(0));
    await waitFor(() => expect(probeReading('done')).toBe(''));
    expect(Element.prototype.scrollBy).not.toHaveBeenCalled();
  });

  it('the selected record is framed, and pressing on another selects it', async () => {
    await unfolded();
    expect(card(0)).toHaveClass('record--selected');
    expect(card(1)).not.toHaveClass('record--selected');
    fireEvent.mouseDown(allElements('.record__line', card(2))[0]!);
    await findProbeReading('record', 'r3');
    expect(card(2)).toHaveClass('record--selected');
    expect(card(0)).not.toHaveClass('record--selected');
  });

  it('the focus arriving in a value selects its record', async () => {
    await unfolded();
    fireEvent.focusIn(getElement('.value[data-key="fields.name"]', card(1)));
    await findProbeReading('record', 'r2');
  });

  it('clicking a record shows its scan', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
    });

    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await waitFor(() => expect(allElements('.part')).not.toHaveLength(0));
    unfold('p1');
    fireEvent.mouseDown(card(1));
    await waitFor(() => expect(getElement('.scan__image')).toHaveAttribute('src', '/scans/a/r2.jpg'));
  });

  it('selecting another record re-renders only the two cards whose selection changed', async () => {
    await unfolded();
    heads.length = 0;
    fireEvent.mouseDown(card(2));
    await findProbeReading('record', 'r3');
    expect(heads.sort()).toEqual([0, 2]);
  });
});
