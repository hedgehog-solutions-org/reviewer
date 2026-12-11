import { describe, expect, it } from 'vitest';
import { MarkKind, type Segment } from '@domain/marked-text';
import ShownText from '@pages/review/models/shown-text';

const text = (value: string): Segment => ({ kind: MarkKind.Text, text: value });
const uncertain = (value: string): Segment => ({ kind: MarkKind.Uncertain, text: value });
const unreadable = (value = '[unreadable]'): Segment => ({ kind: MarkKind.Unreadable, text: value });

describe('ShownText', () => {
  describe('the text a value holds', () => {
    it('is its marked text with every run of spaces made one and the ends trimmed', () => {
      expect(new ShownText([text('  Ivan   '), uncertain('Petro'), text('\n ')]).text)
        .toBe('Ivan __Petro__');
    });

    it('keeps a mark typed over as plain text', () => {
      expect(new ShownText([unreadable('Ivan'), text(' '), uncertain('Koval')]).text)
        .toBe('Ivan __Koval__');
    });
  });

  describe('a place on the page, in the text', () => {
    const doubled = new ShownText([text('Ivan  Petrenko')]);

    it('after a double space counts the two spaces as one', () => {
      expect(doubled.toText(6)).toBe(5);
      expect(doubled.toText(14)).toBe(13);
    });

    it('between the two spaces of a double space is after the one kept', () => {
      expect(doubled.toText(5)).toBe(5);
    });

    it('before a leading space is the start, and after a trailing one is the end', () => {
      const padded = new ShownText([text(' Ivan ')]);
      expect(padded.toText(1)).toBe(0);
      expect(padded.toText(6)).toBe(4);
    });

    it('after an nbsp or a newline counts it as a space', () => {
      expect(new ShownText([text('Ivan Koval')]).toText(5)).toBe(5);
      expect(new ShownText([text('Ivan\n\nKoval')]).toText(6)).toBe(5);
    });

    it('after a mark does not count the brackets the text writes around it', () => {
      const marked = new ShownText([uncertain('Ivan'), text(' Koval')]);
      expect(marked.text).toBe('__Ivan__ Koval');
      expect(marked.toText(5)).toBe(5);
      expect(marked.toText(4)).toBe(4);
    });

    it('counts a surrogate pair as the two units it is on the page', () => {
      expect(new ShownText([text('a😀b')]).toText(3)).toBe(3);
    });

    it('back on the page is the first place that lands there', () => {
      expect(doubled.toDom(5)).toBe(5);
      expect(doubled.toDom(13)).toBe(14);
      expect(new ShownText([uncertain('Ivan'), text(' Koval')]).toDom(4)).toBe(4);
    });
  });
});
