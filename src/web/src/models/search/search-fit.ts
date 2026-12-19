import { Match } from '@domain/search';

// WHY: mirrors src/reviewer/domain/search_fit.py; its tests hold the same cases: keep in step.
class SearchFit {
  static readonly SAME_START = 2;

  private static readonly SHARES: Readonly<Record<number, readonly [number, number]>> = {
    [Match.Typos]: [1, 4],
    [Match.Similar]: [2, 5],
    [Match.Broad]: [1, 2],
    [Match.LongShot]: [2, 3],
  };

  private static readonly DIGIT = /\p{N}/u;

  static hasDigit(word: string): boolean {
    return SearchFit.DIGIT.test(word);
  }

  static allowedEdits(asked: string, match: Match): number {
    if (match === Match.Exact) {
      return 0;
    }

    const share = SearchFit.SHARES[match];

    if (!share) {
      throw new RangeError(`no such match: ${String(match)}`);
    }

    const [top, bottom] = share;

    return SearchFit.hasDigit(asked) ? 0 : Math.floor(([...asked].length * top) / bottom);
  }

  // WHY: both words come folded; a word asked for has two letters or digits, as a search's have.
  static fits(asked: string, word: string, match: Match): boolean {
    const letters = [...asked];
    const own = [...word];
    const start = SearchFit.SAME_START;

    if (letters.length < start || letters.slice(0, start).join('') !== own.slice(0, start).join('')) {
      return false;
    }

    const limit = SearchFit.allowedEdits(asked, match);

    if (limit === 0) {
      return word.startsWith(asked);
    }

    const beginning = own.slice(0, letters.length + limit);
    let row = beginning.map((_, at) => at + 1);
    row.unshift(0);

    const within = letters.every((letter, at) => {
      const before = row;
      row = [at + 1];

      beginning.forEach((other, j) => {
        row.push(Math.min(
          (before[j + 1] ?? 0) + 1,
          (row[j] ?? 0) + 1,
          (before[j] ?? 0) + (letter === other ? 0 : 1),
        ));
      });

      return Math.min(...row) <= limit;
    });

    return within && Math.min(...row) <= limit;
  }

  // WHY: a word that begins with the one asked is found exactly; one that only fits, closely.
  static exact(asked: string, word: string): boolean {
    return [...asked].length >= SearchFit.SAME_START && word.startsWith(asked);
  }
}

export default SearchFit;
