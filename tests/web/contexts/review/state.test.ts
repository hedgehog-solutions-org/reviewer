import { describe, expect, it } from 'vitest';
import { PartStatus } from '@domain/book';
import {
  documentTaken, entered, entryOf, firstUsable, initialState, listed, opened, partToggled,
  recordOf, rememberedIndex, revealSelection, scanShown, selected, statusTaken, ticked,
} from '@contexts/review/state';
import type { ReviewState } from '@typings/state';
import {
  entry, onePart, payload, twoParts,
} from '../../support/books';

const books = [entry('a'), entry('b'), entry('c')];
const withList = listed(initialState, books);

const openAt = (record?: number | string, state: ReviewState = withList) => (
  opened(state, 'b', payload(), record)
);

const opens = (state: ReviewState) => [...state.openParts].sort();

describe('the review state', () => {
  describe('the list of books', () => {
    it('the list is the books the server answers', () => {
      expect(withList.books).toEqual(books);
      expect(withList.listed).toBe(true);
    });

    it('nothing is listed before the server answers', () => {
      expect(initialState.listed).toBe(false);
    });

    it('the list read again finds the open book where it now is', () => {
      const open = opened(withList, 'b', payload(), 0);
      const state = listed(open, [entry('c'), entry('a'), entry('b')]);
      expect(state.bookIndex).toBe(2);
      expect(entryOf(state)?.id).toBe('b');
    });

    it('the list read again without the open book chooses no entry of it', () => {
      const open = opened(withList, 'b', payload(), 0);
      const state = listed(open, [entry('a'), entry('c')]);
      expect(state.bookIndex).toBe(-1);
      expect(entryOf(state)).toBeUndefined();
    });
  });

  describe('entering the page', () => {
    it('the page is being entered from the start, and still is once the books are listed', () => {
      expect(initialState.entering).toBe(true);
      expect(withList.entering).toBe(true);
    });

    it('the first book opened ends the entering, in the same change that shows it', () => {
      expect(openAt().entering).toBe(false);
    });

    it('entering ends without a book when none comes', () => {
      expect(entered(withList)).toEqual({ ...withList, entering: false });
    });

    it('a page already entered is left as it is, so nothing is drawn again', () => {
      const open = openAt();
      expect(entered(open)).toBe(open);
    });
  });

  describe('opening a book', () => {
    it('opening a book selects its first record when no place is asked', () => {
      const state = openAt();
      expect(state.bookIndex).toBe(1);
      expect(state.bookId).toBe('b');
      expect(recordOf(state)?.id).toBe('r1');
    });

    it('a book opened afresh shows its parts folded', () => {
      expect(opens(openAt())).toEqual([]);
    });

    it('a book with a single part opens with that part unfolded', () => {
      expect(opens(opened(withList, 'a', payload(onePart()), 0))).toEqual(['p9']);
    });

    it('opening a book at a record id selects that record and unfolds its part', () => {
      const state = openAt('r3');
      expect(state.recordIndex).toBe(2);
      expect(opens(state)).toEqual(['p2']);
    });

    it('opening a book at a record id it does not hold selects the first record, folded', () => {
      const state = openAt('gone');
      expect(state.recordIndex).toBe(0);
      expect(opens(state)).toEqual([]);
    });

    it('opening a book at a place past its end selects its last record', () => {
      expect(openAt(9).recordIndex).toBe(2);
    });

    it('opening a book at a place before its start selects its first record', () => {
      expect(openAt(-4).recordIndex).toBe(0);
    });

    it('opening a book with no records selects nothing', () => {
      const state = opened(withList, 'b', payload({ title: 'Empty', parts: [] }), 0);
      expect(state.recordIndex).toBe(-1);
      expect(recordOf(state)).toBeUndefined();
    });

    it('opening a book shows the first scan of the selected record', () => {
      const before = scanShown(openAt(), 1);
      expect(opened(before, 'a', payload(), 1).scanIndex).toBe(0);
    });

    it('opening a book takes its version and the records ticked as done', () => {
      const state = opened(withList, 'b', payload(twoParts(), { version: 'v7', done: ['r2'] }), 0);
      expect(state.version).toBe('v7');
      expect([...state.done]).toEqual(['r2']);
    });

    it('opening a book counts its progress in the list from what is done', () => {
      const state = opened(withList, 'b', payload(twoParts(), { done: ['r1', 'r3'] }), 0);
      expect(entryOf(state)).toMatchObject({ records: 3, done: 2, status: PartStatus.Draft });
      expect(entryOf(state)?.parts.map((part) => part.done)).toEqual([1, 1]);
    });

    it('opening a book gives its entry in the list the title the book now has', () => {
      expect(entryOf(openAt())?.title).toBe('Births 1946');
    });

    it('a book with no title keeps the title the list gave it', () => {
      const state = opened(withList, 'b', payload({ parts: twoParts().parts }), 0);
      expect(entryOf(state)?.title).toBe('Title b');
    });

    it('an answer is opened as the book it was asked for, wherever the list now has it', () => {
      const reordered = listed(withList, [entry('c'), entry('a'), entry('b')]);
      const state = opened(reordered, 'b', payload(), 0);
      expect(state.bookIndex).toBe(2);
      expect(state.bookId).toBe('b');
      expect(entryOf(state)?.title).toBe('Births 1946');
    });

    it('a book no longer in the list is still opened, with no entry of the list chosen', () => {
      const state = opened(withList, 'gone', payload(), 0);
      expect(state.bookId).toBe('gone');
      expect(state.bookIndex).toBe(-1);
      expect(recordOf(state)?.id).toBe('r1');
      expect(state.books).toEqual(books);
    });
  });

  describe('reading the open book again', () => {
    const moved = {
      title: 'Births 1946',
      parts: [twoParts().parts[1]!, twoParts().parts[0]!],
    };

    it('reading the same book again keeps the selected record by its id, even when it moved', () => {
      const before = selected(openAt(), 1);
      expect(opened(before, 'b', payload(moved), before.recordIndex).recordIndex).toBe(2);
    });

    it('reading the same book again keeps the parts that were unfolded', () => {
      const before = partToggled(selected(openAt(), 2), 'p1');
      expect(opens(opened(before, 'b', payload(), 0))).toEqual(['p1', 'p2']);
    });

    it('reading the same book again unfolds the part of the record it stays on', () => {
      const before = selected(openAt(), 2, false);
      expect(opens(opened(before, 'b', payload(), 0))).toEqual(['p2']);
    });

    it('reading the same book again at a record id goes to that record', () => {
      const before = selected(openAt(), 1);
      expect(recordOf(opened(before, 'b', payload(), 'r3'))?.id).toBe('r3');
    });

    it('a record gone when the book is read again leaves the place asked for', () => {
      const before = selected(openAt(), 2);
      const without = { title: 'x', parts: [twoParts().parts[0]!] };
      expect(recordOf(opened(before, 'b', payload(without), 1))?.id).toBe('r2');
    });

    it('a document handed in keeps the selected record by its id and the ticks', () => {
      const before = selected(opened(withList, 'b', payload(twoParts(), { done: ['r1'] }), 0), 1);
      const state = documentTaken(before, 'b', moved, 'v2');
      expect(recordOf(state)?.id).toBe('r2');
      expect(state.version).toBe('v2');
      expect([...state.done]).toEqual(['r1']);
    });

    it('a document handed in for a book no longer open is dropped', () => {
      const before = openAt();
      expect(documentTaken(before, 'a', moved, 'v2')).toBe(before);
    });
  });

  describe('where an opening landed', () => {
    it('a book opened afresh with no place asked for landed unplaced', () => {
      expect(openAt().landed).toEqual({ placed: false, tick: 1 });
    });

    it('a book opened at a record id landed placed', () => {
      expect(openAt('r3').landed?.placed).toBe(true);
    });

    it('a book opened at a remembered record it no longer holds still landed placed', () => {
      expect(openAt('gone').landed?.placed).toBe(true);
    });

    it('a book opened at a place in it landed placed', () => {
      expect(openAt(2).landed?.placed).toBe(true);
    });

    it('a book read again landed placed', () => {
      expect(opened(openAt(), 'b', payload()).landed).toEqual({ placed: true, tick: 2 });
    });

    it('a document handed in landed placed', () => {
      expect(documentTaken(openAt(), 'b', twoParts(), 'v2').landed).toEqual({ placed: true, tick: 2 });
    });

    it('nothing has landed before a book is opened', () => {
      expect(withList.landed).toBeNull();
    });
  });

  describe('selecting', () => {
    it('selecting a record unfolds its part', () => {
      expect(opens(selected(openAt(), 2))).toEqual(['p2']);
    });

    it('selecting a record without revealing it leaves its part folded', () => {
      const state = selected(openAt(), 2, false);
      expect(state.recordIndex).toBe(2);
      expect(opens(state)).toEqual([]);
    });

    it('selecting another record shows its first scan', () => {
      expect(selected(scanShown(openAt(), 1), 1).scanIndex).toBe(0);
    });

    it('selecting the record already selected keeps the scan shown', () => {
      expect(selected(scanShown(openAt(), 1), 0).scanIndex).toBe(1);
    });

    it('selecting the selected record again changes nothing', () => {
      const state = selected(openAt(), 1);
      expect(selected(state, 1)).toBe(state);
    });

    it('selecting a place outside the book changes nothing', () => {
      const state = openAt();
      expect(selected(state, 3)).toBe(state);
      expect(selected(state, -1)).toBe(state);
    });

    it('a part folds and unfolds in turn', () => {
      const once = partToggled(openAt(), 'p1');
      expect(opens(once)).toEqual(['p1']);
      expect(opens(partToggled(once, 'p1'))).toEqual([]);
    });
  });

  describe('ticks and statuses', () => {
    it('a tick takes the records done that the server answers and counts the progress again', () => {
      const state = ticked(openAt(), 'r1', true, ['r1', 'r2']);
      expect([...state.done]).toEqual(['r1', 'r2']);
      expect(entryOf(state)?.done).toBe(2);
    });

    it('a record ticked as done moves the selection to the next record, in the next part too', () => {
      const state = ticked(selected(openAt(), 1, false), 'r2', true, ['r2']);
      expect(recordOf(state)?.id).toBe('r3');
      expect(opens(state)).toEqual(['p2']);
    });

    it('a record unticked keeps the selection', () => {
      expect(ticked(selected(openAt(), 1), 'r2', false, []).recordIndex).toBe(1);
    });

    it('the last record ticked keeps the selection', () => {
      expect(ticked(selected(openAt(), 2), 'r3', true, ['r3']).recordIndex).toBe(2);
    });

    it('a status the server accepts is the part\'s status, with the book\'s new version', () => {
      const state = statusTaken(openAt(), 'p2', PartStatus.Done, 'v2');
      expect(state.document?.part('p2')?.status).toBe(PartStatus.Done);
      expect(state.version).toBe('v2');
      expect(entryOf(state)?.parts.map((part) => part.status)).toEqual(['draft', 'done']);
    });

    it('every part done makes the book done in the list', () => {
      const one = statusTaken(openAt(), 'p1', PartStatus.Done, 'v2');
      expect(entryOf(one)?.status).toBe(PartStatus.Draft);
      expect(entryOf(statusTaken(one, 'p2', PartStatus.Done, 'v3'))?.status).toBe(PartStatus.Done);
    });
  });

  describe('revealing', () => {
    it('revealing the selection asks for the record to be scrolled to, anew each time', () => {
      const once = revealSelection(selected(openAt(), 1));
      expect(once.revealed).toEqual({ index: 1, tick: 1 });
      expect(revealSelection(once).revealed).toEqual({ index: 1, tick: 2 });
    });

    it('nothing selected is nothing to reveal', () => {
      expect(revealSelection(withList).revealed).toBeNull();
    });
  });

  describe('where to go on entering', () => {
    const place = { book: 'b', record: 'r2' };

    it('the remembered book is found by its name', () => {
      expect(rememberedIndex(books, place)).toBe(1);
    });

    it('a remembered book that cannot be read is not gone to', () => {
      expect(rememberedIndex([entry('a'), entry('b', { error: true })], place)).toBe(-1);
    });

    it('no remembered place is no remembered book', () => {
      expect(rememberedIndex(books, null)).toBe(-1);
    });

    it('the first usable book is the first that can be read', () => {
      expect(firstUsable([entry('a', { error: true }), entry('b')])).toBe(1);
      expect(firstUsable([entry('a', { error: true })])).toBe(-1);
    });
  });
});
