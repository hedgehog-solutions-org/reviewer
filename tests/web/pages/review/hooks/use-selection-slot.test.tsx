import { fireEvent, screen, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { DetailsProvider } from '@contexts/details';
import { FindProvider } from '@contexts/find';
import { IssuesProvider, useIssues } from '@contexts/issues';
import { SyncProvider } from '@contexts/sync';
import type { Book } from '@typings/book';
import Panel from '@pages/review/components/panel';
import Transcript from '@pages/review/components/transcript';
import PanelModel from '@pages/review/models/panel-model';
import useSelectionSlot from '@pages/review/hooks/use-selection-slot';
import { part, payload } from '../../../support/books';
import { ok } from '../../../support/fake-http';
import mountReview from '../../../support/mount-review';
import { press } from '../../../support/review-probe';

const Follower = () => {
  useSelectionSlot();
  const { total, canMark, canWrap } = useIssues();

  return <p>{`issues: ${total}, mark: ${canMark ? 'yes' : 'no'}, wrap: ${canWrap ? 'yes' : 'no'}`}</p>;
};

const deaths = (): Book => ({
  title: 'Deaths',
  parts: [{
    ...part('q1', [
      { id: 'd1', scans: [], fields: { name: 'Anna' } },
      { id: 'd2', scans: [], fields: { name: '[unreadable] __Koval__' } },
    ]),
    fields: [{ key: 'name', label: { en: 'Name' } }],
  }],
});

const mount = async () => {
  const mounted = await mountReview(
    <SyncProvider>
      <DetailsProvider>
        <IssuesProvider>
          <FindProvider>
            <Panel />
            <Transcript />
            <Follower />
          </FindProvider>
        </IssuesProvider>
      </DetailsProvider>
    </SyncProvider>,
    { routes: { 'GET /api/books/b': ok(payload(deaths())) } },
  );

  fireEvent.click(mounted.container.querySelector('.part[data-part="p1"] .part__head')!);

  return mounted;
};

const value = (container: Element, record: number, key = 'fields.name') => (
  container.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${key}"]`)!
);

const caretAt = (node: Node, offset: number, end = offset) => {
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(node, end);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent(document, new Event('selectionchange'));
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('the slot at the caret', () => {
  it('a caret inside a mark makes it the current issue, drawn as such', async () => {
    const { container } = await mount();
    const mark = value(container, 1).querySelector('.mark')!;
    caretAt(mark.firstChild!, 2);
    await waitFor(() => expect(mark).toHaveClass('mark--current'));
  });

  it('a caret between marks makes no mark current', async () => {
    const { container } = await mount();
    const mark = value(container, 1).querySelector('.mark')!;
    caretAt(mark.firstChild!, 2);
    await waitFor(() => expect(mark).toHaveClass('mark--current'));
    caretAt(value(container, 1).firstChild!, 2);
    await waitFor(() => expect(mark).not.toHaveClass('mark--current'));
  });

  it('a selection of plain text in a value can be marked and wrapped', async () => {
    const { container } = await mount();
    caretAt(value(container, 0, 'fields.father').firstChild!, 0, 3);
    expect(await screen.findByText('issues: 3, mark: yes, wrap: yes')).toBeInTheDocument();
  });

  it('a caret in plain text can take [unreadable] only', async () => {
    const { container } = await mount();
    caretAt(value(container, 0, 'fields.father').firstChild!, 1);
    expect(await screen.findByText('issues: 3, mark: yes, wrap: no')).toBeInTheDocument();
  });

  it('a selection inside a mark cannot be marked', async () => {
    const { container } = await mount();
    caretAt(value(container, 1).querySelector('.mark')!.firstChild!, 0, 2);
    expect(await screen.findByText('issues: 3, mark: no, wrap: no')).toBeInTheDocument();
  });

  it('a caret moved does not draw the list of books again', async () => {
    const { container } = await mount();
    const mark = value(container, 1).querySelector('.mark')!;
    caretAt(value(container, 1).firstChild!, 1);
    await screen.findByText('issues: 3, mark: yes, wrap: no');
    const labels = vi.spyOn(PanelModel, 'bookLabel');
    caretAt(mark.firstChild!, 2);
    await waitFor(() => expect(mark).toHaveClass('mark--current'));
    expect(labels).not.toHaveBeenCalled();
  });

  it('typing over an [unreadable] does not make another mark current', async () => {
    const { container } = await mount();
    press('choose b');
    await screen.findByText('book: b at 1');
    const field = value(container, 1);
    const unreadable = field.querySelector('.mark--unreadable')!;
    unreadable.textContent = 'Ivan';
    fireEvent.input(field);
    caretAt(unreadable.firstChild!, 4);
    await screen.findByText(/^issues: 1,/);
    expect(field.querySelector('.mark--current')).toBeNull();
  });

  it('only the span that is the current mark is drawn as current', async () => {
    const { container } = await mount();
    press('choose b');
    await screen.findByText('book: b at 1');
    const field = value(container, 1);
    const [typedOver, koval] = Array.from(field.querySelectorAll('.mark'));
    typedOver!.textContent = 'Ivan';
    fireEvent.input(field);
    caretAt(koval!.firstChild!, 2);
    await waitFor(() => expect(koval).toHaveClass('mark--current'));
    expect(typedOver).not.toHaveClass('mark--current');
  });

  it('typing in a value is handed to the issues at once', async () => {
    const { container } = await mount();
    const field = value(container, 0);
    field.focus();
    field.replaceChildren('Ivan Petrenko');
    fireEvent.input(field);
    expect(await screen.findByText(/^issues: 2,/)).toBeInTheDocument();
  });

  it('a book of one part opened afresh shows the card of its first issue', async () => {
    const { container } = await mount();
    press('choose b');
    await screen.findByText('record: d2');
    const card = container.querySelector('.record[data-record="1"]')!;
    await waitFor(() => expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'start' }));
  });
});
