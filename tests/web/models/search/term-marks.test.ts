import { describe, expect, it } from 'vitest';

import TermMarks from '@models/search/term-marks';

const marked = (text: string, query: string) => TermMarks.pieces(text, query)
  .map((piece) => (piece.matched ? `[${piece.text}]` : piece.text)).join('');

describe('TermMarks', () => {
  it('marks where a term of the query lies in the text, as typed', () => {
    expect(marked('88/689/0/-/19', '88/689')).toBe('[88/689]/0/-/19');
  });

  it('marks every term, wherever and however often it lies, whatever the case', () => {
    expect(marked('127-1012-2301', 'бугай 1012 23')).toBe('127-[1012]-[23]01');
    expect(marked('Domotkan', 'dOMOT')).toBe('[Domot]kan');
    expect(marked('Р-12-Р', 'р')).toBe('[Р]-12-[Р]');
  });

  it('marks nothing where no term lies, and an empty text has no pieces', () => {
    expect(TermMarks.pieces('193-2-187', 'Бугай')).toEqual([{ text: '193-2-187', matched: false, close: false }]);
    expect(TermMarks.pieces('', 'x')).toEqual([]);
  });
});
