import { fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { DetailsProvider } from '@contexts/details';
import { FindProvider } from '@contexts/find';
import { IssuesProvider, useIssues } from '@contexts/issues';
import { LettersProvider } from '@contexts/letters';
import { SyncProvider } from '@contexts/sync';
import type { Book } from '@typings/book';
import Panel from '@pages/review/components/panel';
import Transcript from '@pages/review/components/transcript';
import PanelModel from '@pages/review/models/panel-model';
import useSelectionSlot from '@pages/review/hooks/use-selection-slot';
import { part, payload } from '../../../support/books';
import { allElements, getElement, queryElement } from '../../../support/elements';
import { ok } from '../../../support/fake-http';
import mountReview from '../../../support/mount-review';
import { findProbeReading } from '../../../support/probe-reading';
import { press } from '../../../support/review-probe';

const Follower = () => {
  useSelectionSlot();
  const { total, canMark, canWrap } = useIssues();

  return (
    <p
      className="probe__issues"
      data-total={total}
      data-can-mark={String(canMark)}
      data-can-wrap={String(canWrap)}
    />
  );
};

const followed = () => {
  const { total, canMark, canWrap } = getElement('.probe__issues').dataset;

  return { total: Number(total), canMark: canMark === 'true', canWrap: canWrap === 'true' };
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
            <LettersProvider>
              <Panel />
              <Transcript />
              <Follower />
            </LettersProvider>
          </FindProvider>
        </IssuesProvider>
      </DetailsProvider>
    </SyncProvider>,
    { routes: { 'GET /api/books/b': ok(payload(deaths())) } },
  );

  fireEvent.click(getElement('.part[data-part="p1"] .part__head'));

  return mounted;
};

const value = (record: number, key = 'fields.name') => (
  getElement(`.value[data-record="${record}"][data-key="${key}"]`)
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

describe('useSelectionSlot()', () => {
  it('a caret inside a mark makes it the current issue, drawn as such', async () => {
    await mount();
    const mark = allElements('.mark', value(1))[0]!;
    caretAt(mark.firstChild!, 2);
    await waitFor(() => expect(mark).toHaveClass('mark--current'));
  });

  it('a caret between marks makes no mark current', async () => {
    await mount();
    const mark = allElements('.mark', value(1))[0]!;
    caretAt(mark.firstChild!, 2);
    await waitFor(() => expect(mark).toHaveClass('mark--current'));
    caretAt(value(1).firstChild!, 2);
    await waitFor(() => expect(mark).not.toHaveClass('mark--current'));
  });

  it('a selection of plain text in a value can be marked and wrapped', async () => {
    await mount();
    caretAt(value(0, 'fields.father').firstChild!, 0, 3);
    await waitFor(() => expect(followed()).toEqual({ total: 3, canMark: true, canWrap: true }));
  });

  it('a caret in plain text can take [unreadable] only', async () => {
    await mount();
    caretAt(value(0, 'fields.father').firstChild!, 1);
    await waitFor(() => expect(followed()).toEqual({ total: 3, canMark: true, canWrap: false }));
  });

  it('a selection inside a mark cannot be marked', async () => {
    await mount();
    caretAt(allElements('.mark', value(1))[0]!.firstChild!, 0, 2);
    await waitFor(() => expect(followed()).toEqual({ total: 3, canMark: false, canWrap: false }));
  });

  it('a caret moved does not draw the list of books again', async () => {
    await mount();
    const mark = allElements('.mark', value(1))[0]!;
    caretAt(value(1).firstChild!, 1);
    await waitFor(() => expect(followed()).toEqual({ total: 3, canMark: true, canWrap: false }));
    const labels = vi.spyOn(PanelModel, 'bookLabel');
    caretAt(mark.firstChild!, 2);
    await waitFor(() => expect(mark).toHaveClass('mark--current'));
    expect(labels).not.toHaveBeenCalled();
  });

  it('typing over an [unreadable] does not make another mark current', async () => {
    await mount();
    press('choose b');
    await findProbeReading('book', 'b at 1');
    const field = value(1);
    const unreadable = getElement('.mark--unreadable', field);
    unreadable.textContent = 'Ivan';
    fireEvent.input(field);
    caretAt(unreadable.firstChild!, 4);
    await waitFor(() => expect(followed().total).toBe(1));
    expect(queryElement('.mark--current', field)).toBeNull();
  });

  it('only the span that is the current mark is drawn as current', async () => {
    await mount();
    press('choose b');
    await findProbeReading('book', 'b at 1');
    const field = value(1);
    const [typedOver, koval] = allElements('.mark', field);
    typedOver!.textContent = 'Ivan';
    fireEvent.input(field);
    caretAt(koval!.firstChild!, 2);
    await waitFor(() => expect(koval).toHaveClass('mark--current'));
    expect(typedOver).not.toHaveClass('mark--current');
  });

  it('typing in a value is handed to the issues at once', async () => {
    await mount();
    const field = value(0);
    field.focus();
    field.replaceChildren('Ivan Petrenko');
    fireEvent.input(field);
    await waitFor(() => expect(followed().total).toBe(2));
  });

  it('a book of one part opened afresh shows the card of its first issue', async () => {
    await mount();
    press('choose b');
    await findProbeReading('record', 'd2');
    const card = getElement('.record[data-record="1"]');
    await waitFor(() => expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'start' }));
  });
});
