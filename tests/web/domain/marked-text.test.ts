import { describe, expect, it } from 'vitest';

import {
  MarkedText, MarkKind, type MarkupNode, type Segment,
} from '@domain/marked-text';

const { parse, serialize } = MarkedText;

describe('MarkedText', () => {
  describe('doubt marks in transcript text', () => {
    it('are three: uncertain __text__, a guess ~~text~~ and [unreadable]', () => {
      expect(parse('зав. __Слабко__, підпис ~~Сират~~ і [unreadable].')).toEqual([
        { kind: MarkKind.Text, text: 'зав. ' },
        { kind: MarkKind.Uncertain, text: 'Слабко' },
        { kind: MarkKind.Text, text: ', підпис ' },
        { kind: MarkKind.Guess, text: 'Сират' },
        { kind: MarkKind.Text, text: ' і ' },
        { kind: MarkKind.Unreadable, text: '[unreadable]' },
        { kind: MarkKind.Text, text: '.' },
      ]);
    });

    it('are absent from plain text, which is one segment', () => {
      expect(parse('Бугай Олег (ч)')).toEqual([{ kind: MarkKind.Text, text: 'Бугай Олег (ч)' }]);
    });

    it('are absent from an empty text, which has no segment', () => {
      expect(parse('')).toEqual([]);
    });

    it('left unmatched stay plain text', () => {
      ['__abc', 'a_b', '~~', '____'].forEach((text) => {
        expect(parse(text)).toEqual([{ kind: MarkKind.Text, text }]);
      });
    });

    it('are counted', () => {
      expect(MarkedText.count('__a__ ~~b~~ [unreadable] c')).toBe(3);
      expect(MarkedText.count('Бугай?')).toBe(0);
    });
  });

  describe('writing segments back to text', () => {
    it('gives back exactly the text that was read', () => {
      [
        '', 'a', '__a__', '~~a~~b', '[unreadable]', '__abc', 'a_b', '~~', '____',
        '__a__ __b__', 'x ~~y~~ __z__ [unreadable] w', '__a ~~b~~ c__',
      ].forEach((text) => expect(serialize(parse(text))).toBe(text));
    });

    it('drops a segment that has no text', () => {
      const empty: Segment[] = [
        { kind: MarkKind.Uncertain, text: '' }, { kind: MarkKind.Text, text: 'a' },
      ];

      expect(serialize(empty)).toBe('a');
    });

    it('turns an unreadable mark whose text was typed over into plain text', () => {
      expect(serialize([{ kind: MarkKind.Unreadable, text: 'Петро' }])).toBe('Петро');
    });
  });

  describe('whitespace as it is stored', () => {
    it('is single spaces with none at either end', () => {
      expect(MarkedText.normalise('  a \n b\t c  ')).toBe('a b c');
    });
  });

  describe('a mark’s kind read from outside', () => {
    it('is the kind it names', () => {
      expect(MarkedText.kindOf('guess')).toBe(MarkKind.Guess);
    });

    it('is plain text when it names none or one this version does not know', () => {
      expect(MarkedText.kindOf(undefined)).toBe(MarkKind.Text);
      expect(MarkedText.kindOf('doubtful')).toBe(MarkKind.Text);
    });
  });

  const T = (text: string): MarkupNode => ({ nodeType: 3, textContent: text, childNodes: [] });

  const E = (tag: string, children: MarkupNode[], kind?: MarkKind): MarkupNode => ({
    nodeType: 1,
    tagName: tag,
    childNodes: children,
    textContent: children.map((child) => child.textContent).join(''),
    classList: { contains: (name: string) => name === MarkedText.MARK_CLASS && kind !== undefined },
    dataset: kind === undefined ? {} : { kind },
  });

  describe('an edited value read back from the page', () => {
    it('finds a mark at any depth, as the editor may wrap text in other elements', () => {
      const root = E('SPAN', [
        T('заявник '),
        E('B', [E('SPAN', [T('Бублейник')], MarkKind.Uncertain), T(' Нина')]),
      ]);

      expect(serialize(MarkedText.fromDom(root))).toBe('заявник __Бублейник__ Нина');
    });

    it('turns line breaks into spaces', () => {
      const root = E('SPAN', [T('a'), E('BR', []), T('b')]);
      expect(serialize(MarkedText.fromDom(root))).toBe('a b');
    });

    it('turns blocks into spaces around their text', () => {
      const root = E('SPAN', [T('a'), E('DIV', [T('b')]), E('P', [T('c')])]);
      expect(serialize(MarkedText.fromDom(root)).replace(/\s+/g, ' ').trim()).toBe('a b c');
    });

    it('keeps formatting inside a mark as the mark’s text', () => {
      const root = E('SPAN', [T('a'), E('SPAN', [E('I', [T('c')])], MarkKind.Guess)]);
      expect(serialize(MarkedText.fromDom(root))).toBe('a~~c~~');
    });

    it('leaves out what is no part of the value, such as a comment', () => {
      const comment: MarkupNode = { nodeType: 8, textContent: 'note', childNodes: [] };
      expect(serialize(MarkedText.fromDom(E('SPAN', [T('a'), comment, T('b')])))).toBe('ab');
    });

    it('names an unreadable mark with the fixed word', () => {
      expect(MarkedText.UNREADABLE).toBe('[unreadable]');
    });
  });
});
