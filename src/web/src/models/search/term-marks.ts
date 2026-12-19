import type { FoldPiece } from './search-fold';

// WHY: a book's reference and place find a term as typed, whatever the case: marked where it lies.
class TermMarks {
  static pieces(text: string, query: string): FoldPiece[] {
    const lower = text.toLowerCase();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const marked = new Array<boolean>(text.length).fill(false);

    if (lower.length === text.length) {
      terms.forEach((term) => {
        let at = lower.indexOf(term);

        while (at >= 0) {
          marked.fill(true, at, at + term.length);
          at = lower.indexOf(term, at + 1);
        }
      });
    }

    const pieces: FoldPiece[] = [];

    [...text].reduce((offset, letter) => {
      const matched = marked[offset] === true;
      const last = pieces[pieces.length - 1];

      if (last && last.matched === matched) {
        pieces[pieces.length - 1] = { ...last, text: last.text + letter };
      } else {
        pieces.push({ text: letter, matched, close: false });
      }

      return offset + letter.length;
    }, 0);

    return pieces;
  }
}

export default TermMarks;
