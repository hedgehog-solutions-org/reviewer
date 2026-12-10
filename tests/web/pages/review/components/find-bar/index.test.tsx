import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { FindProvider, useFind } from '@contexts/find';
import FindBar from '@pages/review/components/find-bar';
import Transcript from '@pages/review/components/transcript';
import { type FakeHighlights, drawn, fakeHighlights } from '../../../../support/fake-highlights';
import flush from '../../../../support/flush';
import mountReview, { type MountOptions } from '../../../../support/mount-review';
import { registers } from '../../../../support/registers';
import { ok } from '../../../../support/fake-http';
import { payload } from '../../../../support/books';
import rangeRects, { type Edges } from '../../../../support/range-rects';
import { press } from '../../../../support/review-probe';

const NAME = 'fields.name';
const AREA = { top: 0, bottom: 400 };

const Open = () => {
  const { open } = useFind();

  return <button type="button" onClick={open}>find</button>;
};

const mount = (options: MountOptions = {}) => mountReview(
  <FindProvider>
    <FindBar />
    <Transcript />
    <Open />
  </FindProvider>,
  options,
);

const field = () => screen.getByRole('textbox', { name: 'Find in the book' });

const type = (text: string) => fireEvent.input(field(), { target: { value: text } });

const find = async (text: string) => {
  const mounted = await mount();
  press('find');
  type(text);
  await flush();

  return mounted;
};

const value = (container: Element, record: number, key = NAME) => (
  container.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${key}"]`)!
);

let highlights: FakeHighlights;
let matchAt: Edges;
let noRects: () => void;

beforeEach(() => {
  highlights = fakeHighlights();
  matchAt = { top: 100, bottom: 120 };
  noRects = rangeRects(matchAt);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(AREA as DOMRect);
  document.getSelection()?.removeAllRanges();
});

afterEach(() => {
  vi.unstubAllGlobals();
  noRects();
});

describe('the find bar', () => {
  it('is not shown until it is asked for, then holds the caret', async () => {
    await mount();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    press('find');
    expect(field()).toHaveFocus();
  });

  it('says which match of how many it is at, from the selected record on', async () => {
    await mount();
    press('select r2');
    press('find');
    type('a');
    await flush();
    expect(screen.getByRole('status')).toHaveTextContent('3 of 8');
    expect(screen.getByText('record: r2')).toBeInTheDocument();
  });

  it('says nothing of matches while there is no text to find', async () => {
    await find('');
    expect(screen.getByRole('status')).toHaveTextContent(/^$/);
    expect(screen.getByRole('button', { name: 'Next match (Enter)' })).toBeDisabled();
  });

  it('says so when nothing is found, and marks the field', async () => {
    await find('zzz');
    expect(screen.getByRole('status')).toHaveTextContent('Nothing found');
    expect(screen.getByRole('search')).toHaveClass('find--none');
    expect(screen.getByRole('button', { name: 'Previous match (Shift+Enter)' })).toBeDisabled();
  });

  it('opens the folded part of the match it is at and selects its record', async () => {
    const { container } = await find('taras');
    expect(screen.getByText('record: r3')).toBeInTheDocument();
    expect(screen.getByText('open: p2')).toBeInTheDocument();
    await waitFor(() => expect(drawn(highlights, 'find-current')).toEqual(['Taras']));
    expect(value(container, 2)).toBeInTheDocument();
  });

  it('Enter goes to the next match, round to the first after the last', async () => {
    await find('petr');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2');
  });

  it('Shift+Enter and the arrow up go to the previous match', async () => {
    await find('petr');
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
    fireEvent.click(screen.getByRole('button', { name: 'Previous match (Shift+Enter)' }));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2');
    fireEvent.click(screen.getByRole('button', { name: 'Next match (Enter)' }));
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
  });

  it('the Enter that ends a composition is not a step', async () => {
    await find('petr');
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 });
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2');
  });

  it('Ctrl+G in the field goes to the next match, and Ctrl+F selects its text again', async () => {
    await find('petr');
    expect(fireEvent.keyDown(field(), { code: 'KeyG', ctrlKey: true })).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
    const input = field() as HTMLInputElement;
    input.setSelectionRange(4, 4);
    expect(fireEvent.keyDown(input, { code: 'KeyF', ctrlKey: true })).toBe(false);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4]);
  });

  it('a button pressed leaves the caret in the field', async () => {
    await find('petr');
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Next match (Enter)' }))).toBe(false);
  });

  it('draws the match it is at apart from the others, in the values on the page', async () => {
    await find('petr');
    expect(drawn(highlights, 'find-current')).toEqual(['Petr']);
    expect(drawn(highlights, 'find')).toEqual(['Petr']);
    fireEvent.keyDown(field(), { key: 'Enter' });
    await flush();
    const current = highlights.get('find-current')!.ranges[0]!;
    expect(current.startContainer.parentElement).toHaveAttribute('data-key', 'fields.father');
    expect(current).toBeInstanceOf(Range);
    expect(highlights.get('find')!.ranges[0]).toBeInstanceOf(StaticRange);
  });

  it('draws a match across a doubt mark', async () => {
    await find('ivan p');
    expect(drawn(highlights, 'find-current')).toEqual(['Ivan P']);
  });

  it('brings a match out of sight to the middle of the transcript, and leaves one in sight', async () => {
    const { container } = await mount();
    const transcript = container.querySelector<HTMLElement>('.transcript')!;
    press('find');
    type('petr');
    await flush();
    expect(transcript.scrollTop).toBe(0);
    Object.assign(matchAt, { top: 600, bottom: 620 });
    fireEvent.keyDown(field(), { key: 'Enter' });
    await flush();
    expect(transcript.scrollTop).toBe(410);
  });

  it('a match that a saved value brings, where nothing was found, is not gone to', async () => {
    const { container } = await mount({ book: registers('Petrenko') });
    const transcript = container.querySelector<HTMLElement>('.transcript')!;
    fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);
    press('find');
    type('ivan');
    await flush();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing found');
    Object.assign(matchAt, { top: 600, bottom: 620 });
    press('keep book');
    press('take value');
    await screen.findByText('name r1: Ivan');
    await waitFor(() => expect(drawn(highlights, 'find-current')).toEqual(['Ivan']));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 1');
    expect(transcript.scrollTop).toBe(0);
  });

  it('draws what is typed into a value while it is shown', async () => {
    const { container } = await find('petr');
    value(container, 0, 'fields.father').replaceChildren('Petro Petrenko');
    await waitFor(() => expect(drawn(highlights, 'find')).toEqual(['Petr', 'Petr']));
  });

  it('counts again when a value is saved, and stays at its match', async () => {
    await find('petr');
    press('keep book');
    press('take value');
    await screen.findByText('name r1: Ivan');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 1');
    expect(screen.getByText('record: r1')).toBeInTheDocument();
  });

  it('Escape closes it and leaves the match selected in its value', async () => {
    const { container } = await find('petr');
    expect(fireEvent.keyDown(field(), { key: 'Escape' })).toBe(false);
    await flush();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(value(container, 0)).toHaveFocus();
    expect(document.getSelection()?.toString()).toBe('Petr');
    expect(highlights.size).toBe(0);
  });

  it('Escape and Ctrl+G do on a button of the bar what they do in its field', async () => {
    await find('petr');
    const next = screen.getByRole('button', { name: 'Next match (Enter)' });
    expect(fireEvent.keyDown(next, { code: 'KeyG', ctrlKey: true })).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
    expect(fireEvent.keyDown(next, { key: 'Enter' })).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
    fireEvent.keyDown(next, { key: 'Escape' });
    await flush();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
  });

  it('the Escape that ends a composition does not close it', async () => {
    await find('petr');
    fireEvent.keyDown(field(), { key: 'Escape', isComposing: true });
    await flush();
    expect(screen.getByRole('search')).toBeInTheDocument();
  });

  it('where the web view draws no highlights, still counts, goes on and leaves the match selected', async () => {
    vi.unstubAllGlobals();
    const { container } = await find('petr');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2');
    fireEvent.keyDown(field(), { key: 'Escape' });
    await flush();
    expect(value(container, 0, 'fields.father')).toHaveFocus();
    expect(document.getSelection()?.toString()).toBe('Petr');
  });

  it('in another book starts from that book’s own record', async () => {
    await mount({ routes: { 'GET /api/books/b': ok(payload(registers())) } });
    press('find');
    type('a');
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('3 of 8');
    press('open b');
    await screen.findByText('book: b at 1');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 8');
  });

  it('closed with nothing found, gives the focus back to where it was', async () => {
    const { container } = await mount();
    fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);
    const father = value(container, 0, 'fields.father');
    act(() => father.focus());
    press('find');
    type('zzz');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Close (Esc)' }));
    await flush();
    expect(father).toHaveFocus();
  });

  it('asked for again, keeps its text and selects it; with words selected, looks for those', async () => {
    const { container } = await find('petr');
    fireEvent.keyDown(field(), { key: 'Escape' });
    await flush();
    document.getSelection()?.removeAllRanges();
    press('find');
    expect(field()).toHaveValue('petr');
    fireEvent.keyDown(field(), { key: 'Escape' });
    await flush();
    document.getSelection()?.selectAllChildren(value(container, 0, 'fields.father'));
    press('find');
    expect(field()).toHaveValue('Petro');
  });

  it('is written in the language of the page', async () => {
    await find('zzz');
    press('speak uk');
    expect(await screen.findByRole('textbox', { name: 'Знайти в книзі' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Нічого не знайдено');
  });
});
