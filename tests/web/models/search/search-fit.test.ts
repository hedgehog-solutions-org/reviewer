import { describe, expect, it } from 'vitest';

import { MATCHES, Match } from '@domain/search';
import SearchFit from '@models/search/search-fit';
import SearchFold from '@models/search/search-fold';

const { allowedEdits, fits, hasDigit } = SearchFit;
const { fold } = SearchFold;

// WHY: the rule the plain way, as Taken in tests/test_search_fit.py: by recursion.
const distance = (asked: string, word: string): number => {
  const known = new Map<string, number>();

  const between = (i: number, j: number): number => {
    if (i === 0) {
      return j;
    }

    if (j === 0) {
      return i;
    }

    const key = `${i},${j}`;
    const saved = known.get(key);

    if (saved !== undefined) {
      return saved;
    }

    const changed = asked[i - 1] === word[j - 1] ? 0 : 1;

    const found = Math.min(
      between(i - 1, j) + 1,
      between(i, j - 1) + 1,
      between(i - 1, j - 1) + changed,
    );

    known.set(key, found);

    return found;
  };

  return Math.min(...Array.from({ length: word.length + 1 }, (_, j) => between(asked.length, j)));
};

const SHARES: Readonly<Record<number, (n: number) => number>> = {
  [Match.Typos]: (n) => Math.floor(n / 4),
  [Match.Similar]: (n) => Math.floor((2 * n) / 5),
  [Match.Broad]: (n) => Math.floor(n / 2),
  [Match.LongShot]: (n) => Math.floor((2 * n) / 3),
};

const plainFits = (asked: string, word: string, match: Match): boolean => {
  if (asked.slice(0, 2) !== word.slice(0, 2) || asked.length < 2 || word.length < 2) {
    return false;
  }

  const digit = /\d/.test(asked);
  const edits = match === Match.Exact || digit ? 0 : (SHARES[match]?.(asked.length) ?? 0);

  return distance(asked, word) <= edits;
};

// WHY: a seeded stream of numbers, so the cases checked are the same on every run.
const seeded = (seed: number) => {
  let state = seed;

  return (): number => {
    state = (state * 1103515245 + 12345) % 2147483648;

    return state / 2147483648;
  };
};

describe('SearchFit', () => {
  describe('allowedEdits', () => {
    it('has the five levels of the protocol', () => {
      expect(MATCHES).toEqual([100, 90, 75, 50, 30]);
    });

    it('allows the edits of the protocol\'s table', () => {
      const letters: Readonly<Record<number, string>> = {
        4: 'абвг', 5: 'абвгд', 6: 'абвгде', 8: 'абвгдежз',
      };

      const table: readonly [Match, readonly number[]][] = [
        [Match.Exact, [0, 0, 0, 0]], [Match.Typos, [1, 1, 1, 2]], [Match.Similar, [1, 2, 2, 3]],
        [Match.Broad, [2, 2, 3, 4]], [Match.LongShot, [2, 3, 4, 5]],
      ];

      table.forEach(([match, expected]) => {
        expect([4, 5, 6, 8].map((n) => allowedEdits(letters[n] ?? '', match))).toEqual(expected);
      });
    });

    it('rounds the division down', () => {
      const of = (n: number, match: Match) => allowedEdits('а'.repeat(n), match);
      expect([2, 3, 4, 7, 8].map((n) => of(n, Match.Typos))).toEqual([0, 0, 1, 1, 2]);
      expect([2, 3, 4, 5, 7].map((n) => of(n, Match.Similar))).toEqual([0, 1, 1, 2, 2]);
      expect([2, 3, 4, 5].map((n) => of(n, Match.Broad))).toEqual([1, 1, 2, 2]);
      expect([2, 3, 4, 5, 6].map((n) => of(n, Match.LongShot))).toEqual([1, 2, 2, 3, 4]);
    });

    it('allows a word with a digit no edits at any match', () => {
      MATCHES.forEach((match) => {
        expect(allowedEdits('1946', match)).toBe(0);
        expect(allowedEdits('а12345678', match)).toBe(0);
      });
    });

    it('refuses a match that is none of the five', () => {
      expect(() => allowedEdits('слово', 60 as Match)).toThrow(RangeError);
    });

    it('knows a digit', () => {
      expect([hasDigit('а1'), hasDigit('1946'), hasDigit('слово'), hasDigit('')])
        .toEqual([true, true, false, false]);
    });
  });

  describe('fits', () => {
    it('takes the examples of the protocol', () => {
      ['бугай', 'бугайченко'].forEach((word) => expect(fits('бугай', word, Match.Exact)).toBe(true));

      ['бугуй', 'бугаев', 'бугаенко'].forEach((word) => {
        expect(fits('бугай', word, Match.Typos)).toBe(true);
        expect(fits('бугай', word, Match.Exact)).toBe(false);
      });

      MATCHES.forEach((match) => expect(fits('бугай', 'багай', match)).toBe(false));
    });

    it('at 100 fits exactly the words it begins', () => {
      expect(fits('ду', 'дунай', Match.Exact)).toBe(true);
      expect(fits('дунай', 'дунай', Match.Exact)).toBe(true);
      expect(fits('дунай', 'дуна', Match.Exact)).toBe(false);
      expect(fits('унай', 'дунай', Match.Exact)).toBe(false);
    });

    it('never changes the first two letters', () => {
      MATCHES.forEach((match) => {
        expect(fits('дунай', 'данай', match)).toBe(false);
        expect(fits('дунай', 'унай', match)).toBe(false);
        expect(fits('дунай', 'нунай', match)).toBe(false);
      });
    });

    it('counts an edit as a letter put in, taken out or changed', () => {
      expect(fits('петренко', 'петреенко', Match.Typos)).toBe(true);
      expect(fits('петренко', 'петрнко', Match.Typos)).toBe(true);
      expect(fits('петренко', 'петрунко', Match.Typos)).toBe(true);
      expect(fits('петренко', 'петрунки', Match.Typos)).toBe(true);
      expect(fits('петренко', 'петруаки', Match.Typos)).toBe(false);
      expect(fits('петренко', 'петруаки', Match.Similar)).toBe(true);
    });

    it('compares some beginning of the word', () => {
      expect(fits('петренко', 'петрунковський', Match.Typos)).toBe(true);
      expect(fits('петренко', 'петрунковський', Match.Exact)).toBe(false);
      expect(fits('коваль', 'ковалів', Match.Typos)).toBe(true);
      expect(fits('коваленко', 'ковалів', Match.Typos)).toBe(false);
      expect(fits('коваленко', 'ковалів', Match.Broad)).toBe(true);
    });

    it('takes a word asked for that is longer than the word', () => {
      expect(fits('бугайченко', 'бугай', Match.LongShot)).toBe(true);
      expect(fits('бугайченко', 'бугай', Match.Broad)).toBe(true);
      expect(fits('бугайченко', 'бугай', Match.Similar)).toBe(false);
      expect(fits('бугайченко', 'бугай', Match.Typos)).toBe(false);
    });

    it('finds a word with a digit as typed', () => {
      MATCHES.forEach((match) => {
        expect(fits('1946', '1946', match)).toBe(true);
        expect(fits('194', '1946', match)).toBe(true);
        expect(fits('1946', '1947', match)).toBe(false);
        expect(fits('1946', '194', match)).toBe(false);
        expect(fits('а12', 'а13', match)).toBe(false);
      });
    });

    it('folds first, so what the fold merges costs no edit', () => {
      expect(fits(fold('Іванъ'), fold('Иван'), Match.Exact)).toBe(true);
      expect(fits(fold('Крыжановскій'), fold('Крижановський'), Match.Exact)).toBe(true);
      expect(fits(fold('Хлиборо__б__'), fold('хлиборобський'), Match.Exact)).toBe(true);
    });

    it('fits nothing with a word of fewer than two letters', () => {
      MATCHES.forEach((match) => {
        expect(fits('а', 'а', match)).toBe(false);
        expect(fits('', 'бугай', match)).toBe(false);
        expect(fits('бугай', 'б', match)).toBe(false);
      });
    });

    it('refuses a match that is none of the five', () => {
      expect(() => fits('бугай', 'бугуй', 60 as Match)).toThrow(RangeError);
    });

    it('agrees with the plain way of working it out', () => {
      const chance = seeded(2026);
      const pick = (letters: string) => letters.charAt(Math.floor(chance() * letters.length));
      const run = (from: number, to: number) => from + Math.floor(chance() * (to - from + 1));
      const of = (count: number) => Array.from({ length: count }, () => pick('абвг')).join('');

      Array.from({ length: 3000 }).forEach(() => {
        let asked = of(run(2, 8));
        let word = asked.slice(0, 2) + of(run(0, 10));

        if (chance() < 0.5) {
          word = of(run(2, 10));
        }

        if (chance() < 0.1) {
          asked += '1';
          word += pick('12');
        }

        MATCHES.forEach((match) => {
          expect([asked, word, match, fits(asked, word, match)])
            .toEqual([asked, word, match, plainFits(asked, word, match)]);
        });
      });
    });
  });

  describe('exact', () => {
    it('is a word that begins with the one asked, which has two letters or more', () => {
      expect(SearchFit.exact('бугай', 'бугайченко')).toBe(true);
      expect(SearchFit.exact('бугай', 'бугуй')).toBe(false);
      expect(SearchFit.exact('б', 'бугай')).toBe(false);
    });
  });
});
