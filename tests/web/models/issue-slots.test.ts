import { describe, expect, it } from 'vitest';
import BookDocument from '@domain/book';
import Direction from '@domain/direction';
import { MarkKind, type Segment } from '@domain/marked-text';
import {
  afterDismiss, caretSlot, countedBooks, dismissed, locate, markAt, markRange, markable, marked,
  next, position, retyped, slotOf, slotsOf, textAt, valuesOf,
} from '@models/issue-slots';
import type { Slot, Slots } from '@typings/issue-slots';
import ShownText from '@pages/review/models/shown-text';
import { entry } from '../support/books';
import { registers } from '../support/registers';

const seg = (kind: MarkKind, text: string): Segment => ({ kind, text });

const book = () => new BookDocument(registers());
const saved = () => slotsOf(valuesOf(book(), () => undefined));

const slot = (record: number, key: string, idx: number, vacant = false): Slot => ({
  record, key, idx, vacant,
});

const NAME = 'fields.name';

describe('IssueSlots', () => {
  describe('the issues of a book', () => {
    it('are the marks of every value, record after record, in the order the card shows them', () => {
      const { marks } = saved();

      expect(marks.map((mark) => [mark.record, mark.key, mark.idx, mark.kind])).toEqual([
        [0, NAME, 0, MarkKind.Uncertain],
        [1, NAME, 0, MarkKind.Guess],
        [2, NAME, 0, MarkKind.Unreadable],
      ]);
    });

    it('count a record’s number and date before its fields', () => {
      const document = book();
      const values = valuesOf(document, () => undefined).slice(0, 4).map((value) => value.key);
      expect(values).toEqual(['no', 'date', NAME, 'fields.father']);
    });

    it('take the text being typed in a value over the saved one', () => {
      const typed = (place: { record: number; key: string }) => (
        place.record === 0 && place.key === NAME ? 'Ivan __Petrenko__ ~~x~~' : undefined
      );

      const { marks } = slotsOf(valuesOf(book(), typed));
      expect(marks.filter((mark) => mark.record === 0)).toHaveLength(2);
    });

    it('of a value typed into are counted again from its text alone, the same as counting the whole book', () => {
      const typed = (place: { record: number; key: string }) => (
        place.record === 1 && place.key === NAME ? '__Olena__ ~~Koval~~' : undefined
      );

      const counted = retyped(saved(), { record: 1, key: NAME }, '__Olena__ ~~Koval~~');
      expect(counted).toEqual(slotsOf(valuesOf(book(), typed)));
    });

    it('stay as they were when the value typed into holds the text counted', () => {
      const slots = saved();
      expect(retyped(slots, { record: 1, key: NAME }, 'Olena ~~Koval~~')).toBe(slots);
    });
  });

  describe('the slot', () => {
    it('of a mark is its value and its place among the value’s marks', () => {
      const [, second] = saved().marks;
      expect(second && slotOf(second)).toEqual(slot(1, NAME, 0));
      expect(second && slotOf(second, true)).toEqual(slot(1, NAME, 0, true));
    });

    it('names the mark under it while it is not vacant', () => {
      const slots = saved();
      expect(markAt(slots, slot(1, NAME, 0))?.kind).toBe(MarkKind.Guess);
      expect(markAt(slots, slot(1, NAME, 0, true))).toBeNull();
      expect(markAt(slots, slot(1, NAME, 3))).toBeNull();
      expect(markAt(slots, null)).toBeNull();
    });

    it('after a dismissal is vacant at the same place, so the next step lands on what follows', () => {
      const slots = saved();
      const vacant = afterDismiss(slot(1, NAME, 0));
      expect(vacant).toEqual(slot(1, NAME, 0, true));

      const typed = (place: { record: number; key: string }) => (
        place.record === 1 && place.key === NAME ? 'Olena Koval' : undefined
      );

      const after = slotsOf(valuesOf(book(), typed));
      expect(next(after, vacant, Direction.Forward)).toMatchObject({ record: 2 });
      expect(next(slots, vacant, Direction.Forward)).toMatchObject({ record: 1 });
    });
  });

  describe('locating the slot among the book’s issues', () => {
    it('no slot is before the first issue', () => {
      expect(locate(saved(), null)).toEqual({ index: 0, occupied: false });
    });

    it('a slot on a mark is at that mark, occupied', () => {
      expect(locate(saved(), slot(1, NAME, 0))).toEqual({ index: 1, occupied: true });
    });

    it('a vacant slot on a mark is at that mark, not occupied', () => {
      expect(locate(saved(), slot(1, NAME, 0, true))).toEqual({ index: 1, occupied: false });
    });

    it('a slot past its value’s marks is before the first mark after the value', () => {
      expect(locate(saved(), slot(0, NAME, 1, true))).toEqual({ index: 1, occupied: false });
      expect(locate(saved(), slot(0, 'no', 0, true))).toEqual({ index: 0, occupied: false });
    });

    it('a slot after the last mark is past the end', () => {
      expect(locate(saved(), slot(2, NAME, 1, true))).toEqual({ index: 3, occupied: false });
    });

    it('a slot in a value the book no longer has is before the first issue', () => {
      expect(locate(saved(), slot(9, NAME, 0))).toEqual({ index: 0, occupied: false });
    });
  });

  describe('the next step', () => {
    const slots: Slots = saved();

    it('forward from no slot lands on the first issue', () => {
      expect(next(slots, null, Direction.Forward)).toBe(slots.marks[0]);
    });

    it('forward from a mark lands on the one after it', () => {
      expect(next(slots, slot(0, NAME, 0), Direction.Forward)).toBe(slots.marks[1]);
    });

    it('forward from a vacant slot lands on the mark at it', () => {
      expect(next(slots, slot(1, NAME, 0, true), Direction.Forward)).toBe(slots.marks[1]);
    });

    it('back from a mark or a vacant slot lands on the mark before it', () => {
      expect(next(slots, slot(1, NAME, 0), Direction.Back)).toBe(slots.marks[0]);
      expect(next(slots, slot(1, NAME, 0, true), Direction.Back)).toBe(slots.marks[0]);
    });

    it('there is none past the last issue nor before the first: the book ends there', () => {
      expect(next(slots, slot(2, NAME, 0), Direction.Forward)).toBeUndefined();
      expect(next(slots, slot(0, NAME, 0), Direction.Back)).toBeUndefined();
      expect(next(slots, null, Direction.Back)).toBeUndefined();
    });
  });

  describe('the position', () => {
    it('counts the issues up to the slot, the one under it included', () => {
      const slots = saved();
      expect(position(slots, null)).toBe(0);
      expect(position(slots, slot(1, NAME, 0))).toBe(2);
      expect(position(slots, slot(1, NAME, 0, true))).toBe(1);
    });
  });

  describe('the slot at the caret', () => {
    const place = { record: 0, key: NAME };
    const TEXT = 'a __bc__ d __e__';

    it('inside a mark’s text is that mark', () => {
      expect(caretSlot(place, TEXT, 3, null)).toEqual(slot(0, NAME, 0));
    });

    it('at the end of a mark’s text, in the mark on the page, is that mark', () => {
      expect(caretSlot(place, TEXT, 4, 2)).toEqual(slot(0, NAME, 0));
    });

    it('at the start of a mark’s text, in the mark on the page, is that mark', () => {
      expect(caretSlot(place, TEXT, 2, 2)).toEqual(slot(0, NAME, 0));
    });

    it('at a mark’s edge outside it on the page is the place beside it', () => {
      expect(caretSlot(place, TEXT, 2, null)).toEqual(slot(0, NAME, 0, true));
      expect(caretSlot(place, TEXT, 4, null)).toEqual(slot(0, NAME, 1, true));
    });

    it('between marks is the place before the first mark after the caret', () => {
      expect(caretSlot(place, TEXT, 0, null)).toEqual(slot(0, NAME, 0, true));
      expect(caretSlot(place, TEXT, 5, null)).toEqual(slot(0, NAME, 1, true));
      expect(caretSlot(place, TEXT, 8, null)).toEqual(slot(0, NAME, 2, true));
    });

    it('a caret at the start of a mark touching the one before it is in that mark', () => {
      const touching = '__ab__~~cd~~';
      expect(caretSlot(place, touching, 2, 2)).toEqual(slot(0, NAME, 1));
      expect(caretSlot(place, touching, 2, 0)).toEqual(slot(0, NAME, 0));
    });

    it('a selection of a mark’s whole text is that mark, wherever the page puts its start', () => {
      expect(caretSlot(place, TEXT, 2, null, 4)).toEqual(slot(0, NAME, 0));
    });

    it('a selection reaching out of a mark is the place at its start', () => {
      expect(caretSlot(place, TEXT, 2, null, 6)).toEqual(slot(0, NAME, 0, true));
    });

    it('in a mark on the page whose text is no longer a mark is no mark', () => {
      const shown = new ShownText([seg(MarkKind.Unreadable, 'Ivan'), seg(MarkKind.Text, ' '), seg(MarkKind.Uncertain, 'Koval')]);
      expect(caretSlot(place, shown.text, shown.toText(4), 0)).toEqual(slot(0, NAME, 0, true));
    });
  });

  describe('the place of a mark in its value', () => {
    it('is its text among the value’s shown text', () => {
      expect(markRange('a __bc__ d ~~e~~', 1)).toEqual({ start: 7, end: 8, kind: MarkKind.Guess });
      expect(markRange('a __bc__', 3)).toBeNull();
    });
  });

  describe('marking what is selected on the page', () => {
    const onPage = (segments: Segment[], start: number, end: number, kind: MarkKind) => {
      const shown = new ShownText(segments);

      return marked(shown.text, { start: shown.toText(start), end: shown.toText(end) }, kind)?.text;
    };

    const plain = (value: string) => [seg(MarkKind.Text, value)];

    it('wraps exactly the selection after a double space', () => {
      expect(onPage(plain('Ivan  Petrenko'), 6, 14, MarkKind.Uncertain)).toBe('Ivan __Petrenko__');
      expect(onPage(plain('Ivan  Petrenko'), 6, 14, MarkKind.Unreadable)).toBe('Ivan [unreadable]');
    });

    it('wraps a selection holding a double space as one space', () => {
      expect(onPage(plain('Ivan Petro  Koval'), 5, 17, MarkKind.Guess)).toBe('Ivan ~~Petro Koval~~');
    });

    it('wraps exactly the selection after a leading space or before a trailing one', () => {
      expect(onPage(plain(' Ivan Koval'), 6, 11, MarkKind.Uncertain)).toBe('Ivan __Koval__');
      expect(onPage(plain('Ivan Koval '), 5, 11, MarkKind.Uncertain)).toBe('Ivan __Koval__');
    });

    it('wraps exactly the selection after an nbsp or a newline', () => {
      expect(onPage(plain('Ivan\u00a0Koval'), 5, 10, MarkKind.Uncertain)).toBe('Ivan __Koval__');
      expect(onPage(plain('Ivan\nKoval'), 5, 10, MarkKind.Uncertain)).toBe('Ivan __Koval__');
    });

    it('wraps exactly the selection after a mark, whose brackets the page does not show', () => {
      const segments = [seg(MarkKind.Uncertain, 'Ivan'), seg(MarkKind.Text, ' Koval')];
      expect(onPage(segments, 5, 10, MarkKind.Guess)).toBe('__Ivan__ ~~Koval~~');
    });

    it('wraps a selection touching a mark’s edge from outside', () => {
      const segments = [seg(MarkKind.Uncertain, 'Ivan'), seg(MarkKind.Text, ' Koval')];
      expect(onPage(segments, 4, 10, MarkKind.Guess)).toBe('__Ivan__~~ Koval~~');
    });

    it('refuses a selection across a mark', () => {
      const segments = [seg(MarkKind.Text, 'a '), seg(MarkKind.Uncertain, 'Ivan'), seg(MarkKind.Text, ' Koval')];
      expect(onPage(segments, 0, 8, MarkKind.Guess)).toBeUndefined();
    });

    it('keeps a surrogate pair and a combining letter whole', () => {
      expect(onPage(plain('a😀b'), 1, 3, MarkKind.Uncertain)).toBe('a__😀__b');
      expect(onPage(plain('Ии\u0306 x'), 0, 3, MarkKind.Uncertain)).toBe('__Ии\u0306__ x');
    });
  });

  describe('a selection that can be marked', () => {
    const TEXT = 'Ivan __Petro__ Koval';

    it('lies outside every mark', () => {
      expect(markable({ start: 0, end: 4 }, TEXT)).toBe(true);
      expect(markable({ start: 11, end: 17 }, TEXT)).toBe(true);
    });

    it('touching a mark’s edge from outside still can be marked', () => {
      expect(markable({ start: 0, end: 5 }, TEXT)).toBe(true);
      expect(markable({ start: 10, end: 12 }, TEXT)).toBe(true);
    });

    it('reaching into a mark cannot', () => {
      expect(markable({ start: 3, end: 7 }, TEXT)).toBe(false);
      expect(markable({ start: 0, end: 17 }, TEXT)).toBe(false);
    });

    it('a caret inside a mark cannot', () => {
      expect(markable({ start: 7, end: 7 }, TEXT)).toBe(false);
    });

    it('a caret between marks can', () => {
      expect(markable({ start: 2, end: 2 }, TEXT)).toBe(true);
    });
  });

  describe('marking', () => {
    it('wraps exactly the selection as uncertain or a guess', () => {
      expect(marked('Ivan Petrenko', { start: 5, end: 13 }, MarkKind.Uncertain))
        .toEqual({ text: 'Ivan __Petrenko__', idx: 0 });

      expect(marked('Ivan Petrenko', { start: 0, end: 4 }, MarkKind.Guess))
        .toEqual({ text: '~~Ivan~~ Petrenko', idx: 0 });
    });

    it('counts the new mark after the marks before it', () => {
      expect(marked('__a__ b c', { start: 4, end: 5 }, MarkKind.Guess))
        .toEqual({ text: '__a__ b ~~c~~', idx: 1 });
    });

    it('puts [unreadable] at the caret', () => {
      expect(marked('Ivan Koval', { start: 5, end: 5 }, MarkKind.Unreadable))
        .toEqual({ text: 'Ivan [unreadable]Koval', idx: 0 });
    });

    it('puts [unreadable] in place of the selection', () => {
      expect(marked('Ivan Koval', { start: 5, end: 10 }, MarkKind.Unreadable))
        .toEqual({ text: 'Ivan [unreadable]', idx: 0 });
    });

    it('wraps nothing when nothing or only spaces are selected', () => {
      expect(marked('Ivan Koval', { start: 2, end: 2 }, MarkKind.Uncertain)).toBeNull();
      expect(marked('Ivan Koval', { start: 4, end: 5 }, MarkKind.Guess)).toBeNull();
    });

    it('marks nothing across a mark', () => {
      expect(marked('Ivan __Petro__ Koval', { start: 3, end: 7 }, MarkKind.Guess)).toBeNull();
    });
  });

  describe('dismissing', () => {
    it('takes the mark away and keeps its text', () => {
      expect(dismissed('__a__ b ~~c~~', 1)).toBe('__a__ b c');
      expect(dismissed('__a__ b ~~c~~', 0)).toBe('a b ~~c~~');
    });
  });

  describe('the books counted', () => {
    it('give the open book the issues its values hold now', () => {
      const books = [entry('a', { issues: 2 }), entry('b', { issues: 4 })];
      expect(countedBooks(books, 0, 1).map((each) => each.issues)).toEqual([1, 4]);
    });

    it('are the same list while the count has not changed', () => {
      const books = [entry('a', { issues: 2 })];
      expect(countedBooks(books, 0, 2)[0]).toBe(books[0]);
    });
  });

  describe('the text of a value', () => {
    it('is what the slots were counted from', () => {
      expect(textAt(saved(), { record: 1, key: NAME })).toBe('Olena ~~Koval~~');
      expect(textAt(saved(), { record: 9, key: NAME })).toBe('');
    });
  });
});
