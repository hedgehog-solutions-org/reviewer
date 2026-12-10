import {
  act, fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import ReviewPage from '@pages/review';
import Transcript from '@pages/review/components/transcript';
import { reviewingAppState } from '../../../../../support/app-state';
import deferred from '../../../../../support/deferred';
import { entry, payload } from '../../../../../support/books';
import fakeHttp, { ok } from '../../../../../support/fake-http';
import mountReview from '../../../../../support/mount-review';
import { registers } from '../../../../../support/registers';
import renderApp from '../../../../../support/render-app';
import { press } from '../../../../../support/review-probe';
import tipOf from '../../../../../support/tips';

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

const unfold = (container: Element, part: string) => {
  fireEvent.click(container.querySelector(`.part[data-part="${part}"] .part__head`)!);
};

const card = (container: Element, index: number) => (
  container.querySelector<HTMLElement>(`.record[data-record="${index}"]`)!
);

const tick = (container: Element, index: number) => (
  within(card(container, index)).getByRole<HTMLInputElement>('checkbox')
);

const unfolded = async () => {
  const mounted = await mountReview(<Transcript />);
  unfold(mounted.container, 'p1');
  unfold(mounted.container, 'p2');

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a record card', () => {
  it('its head shows its number and date as values, then its type', async () => {
    const { container } = await unfolded();
    const head = card(container, 0).querySelector('.record__head')!;
    expect(head).toHaveTextContent('№ 1 · 2 Jan · birth');
    expect(head.querySelector('.value[data-key="no"]')).toHaveTextContent('1');
    expect(head.querySelector('.value[data-key="date"]')).toHaveTextContent('2 Jan');
  });

  it('an empty number or date shows what it is for', async () => {
    const { container } = await unfolded();
    const date = card(container, 1).querySelector('.value[data-key="date"]');
    expect(date).toBeEmptyDOMElement();
    expect(date).toHaveAttribute('data-placeholder', 'date');
    expect(card(container, 1).querySelector('.value[data-key="no"]')).toHaveAttribute('data-placeholder', 'no');
  });

  it('a record of the type other shows no type', async () => {
    const { container } = await unfolded();
    expect(card(container, 1).querySelector('.record__head')!.textContent).toBe('№ 2 · ');
  });

  it('the first field is the main line, named only by its placeholder', async () => {
    const { container } = await unfolded();
    const [main] = card(container, 0).querySelectorAll('.record__line');
    expect(main).toHaveClass('record__line--main');
    expect(main!.querySelector('.record__label')).toBeNull();
    expect(main!.querySelector('.value')).toHaveAttribute('data-key', 'fields.name');
    expect(main!.querySelector('.value')).toHaveAttribute('data-placeholder', 'Name');
  });

  it('the other fields are lines labelled with their names, an empty one showing a dash', async () => {
    const { container } = await unfolded();
    const [, other] = card(container, 1).querySelectorAll('.record__line');
    expect(other).not.toHaveClass('record__line--main');
    expect(other!.querySelector('.record__label')).toHaveTextContent('Father:');
    expect(other!.querySelector('.value')).toHaveAttribute('data-placeholder', '—');
    expect(other!.querySelector('.value')).toBeEmptyDOMElement();
  });

  it('a done record is ticked and greyed', async () => {
    const { container } = await mountReview(<Transcript />, { done: ['r2'] });
    unfold(container, 'p1');
    expect(tick(container, 1)).toBeChecked();
    expect(card(container, 1)).toHaveClass('record--done');
    expect(tick(container, 0)).not.toBeChecked();
    expect(card(container, 0)).not.toHaveClass('record--done');
  });

  it('the tick says what ticking it means', async () => {
    const { container } = await unfolded();
    const label = card(container, 0).querySelector('.record__done');
    expect(label).toHaveTextContent('Done');
    expect(tipOf(label)).toBe('This record is checked against the scan');
  });

  it('ticking a record sends it as done, and it is greyed when the server keeps it', async () => {
    const { container, http } = await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': ok({ done: ['r1'] }) },
    });

    unfold(container, 'p1');
    fireEvent.click(tick(container, 0));
    expect(await screen.findByText('done: r1')).toBeInTheDocument();
    expect(http.calls.at(-1)?.body).toEqual({ record: 'r1', done: true });
    expect(card(container, 0)).toHaveClass('record--done');
  });

  it('a tick the server refuses is shown unticked again', async () => {
    const { container } = await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': { status: 500, payload: { error: 'Disk full.' } } },
    });

    unfold(container, 'p1');
    fireEvent.click(tick(container, 0));
    expect(await screen.findByText('redrawn: 1')).toBeInTheDocument();
    expect(tick(container, 0)).not.toBeChecked();
  });

  it('a tick waiting for its answer stays ticked when its card is drawn again meanwhile', async () => {
    const answer = deferred<RawAnswer>();

    const { container } = await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': () => answer.promise },
    });

    unfold(container, 'p1');
    fireEvent.click(tick(container, 1));
    press('select r2');
    await screen.findByText('record: r2');
    press('select r1');
    await screen.findByText('record: r1');
    expect(card(container, 1)).not.toHaveClass('record--selected');
    expect(tick(container, 1)).toBeChecked();
    await act(async () => answer.resolve(ok({ done: ['r2'] })));
    expect(await screen.findByText('done: r2')).toBeInTheDocument();
    expect(tick(container, 1)).toBeChecked();
  });

  it('a tick shows what the book says after it is read again', async () => {
    let reads = 0;

    const { container } = await mountReview(<Transcript />, {
      routes: {
        'PUT /api/books/a/done': ok({ done: ['r1'] }),
        'GET /api/books/a': () => {
          reads += 1;

          return ok(payload(registers(), { version: `v${reads}` }));
        },
      },
    });

    unfold(container, 'p1');
    fireEvent.click(tick(container, 0));
    await screen.findByText('done: r1');
    press('reopen');
    await screen.findByText('version: v2');
    expect(screen.getByText('done:')).toBeInTheDocument();
    expect(tick(container, 0)).not.toBeChecked();
  });

  it('a record ticked as done moves the transcript down by one card, the next under the eyes', async () => {
    const { container } = await mountReview(<Transcript />, {
      routes: { 'PUT /api/books/a/done': ok({ done: ['r1'] }) },
    });

    unfold(container, 'p1');
    vi.spyOn(card(container, 0), 'offsetTop', 'get').mockReturnValue(100);
    vi.spyOn(card(container, 1), 'offsetTop', 'get').mockReturnValue(260);
    fireEvent.click(tick(container, 0));
    expect(await screen.findByText('record: r2')).toBeInTheDocument();
    const transcript = container.querySelector('.transcript')!;
    expect(vi.mocked(Element.prototype.scrollBy).mock.contexts).toEqual([transcript]);
    expect(Element.prototype.scrollBy).toHaveBeenCalledWith({ top: 160, behavior: 'smooth' });
  });

  it('unticking a record does not move the transcript', async () => {
    const { container } = await mountReview(<Transcript />, {
      done: ['r1'],
      routes: { 'PUT /api/books/a/done': ok({ done: [] }) },
    });

    unfold(container, 'p1');
    fireEvent.click(tick(container, 0));
    expect(await screen.findByText('done:')).toBeInTheDocument();
    expect(Element.prototype.scrollBy).not.toHaveBeenCalled();
  });

  it('the selected record is framed', async () => {
    const { container } = await unfolded();
    expect(card(container, 0)).toHaveClass('record--selected');
    expect(card(container, 1)).not.toHaveClass('record--selected');
  });

  it('pressing on a record selects it', async () => {
    const { container } = await unfolded();
    fireEvent.mouseDown(card(container, 2).querySelector('.record__line')!);
    expect(await screen.findByText('record: r3')).toBeInTheDocument();
    expect(card(container, 2)).toHaveClass('record--selected');
    expect(card(container, 0)).not.toHaveClass('record--selected');
  });

  it('the focus arriving in a value selects its record', async () => {
    const { container } = await unfolded();
    fireEvent.focusIn(card(container, 1).querySelector('.value[data-key="fields.name"]')!);
    expect(await screen.findByText('record: r2')).toBeInTheDocument();
  });

  it('clicking a record shows its scan', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
    });

    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await waitFor(() => expect(container.querySelector('.part')).not.toBeNull());
    unfold(container, 'p1');
    fireEvent.mouseDown(card(container, 1));

    await waitFor(() => (
      expect(container.querySelector('.scan__image')).toHaveAttribute('src', '/scans/a/r2.jpg')
    ));
  });

  it('selecting another record re-renders only the two cards whose selection changed', async () => {
    const { container } = await unfolded();
    heads.length = 0;
    fireEvent.mouseDown(card(container, 2));
    await screen.findByText('record: r3');
    expect(heads.sort()).toEqual([0, 2]);
  });
});
