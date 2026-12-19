import { MarkKind, MarkedText } from '@domain/marked-text';
import { Match } from '@domain/search';
import SearchFit from './search-fit';

// WHY: matched is any fit at the match asked; close, a fit that is not the word as typed.
export interface FoldPiece {
  readonly text: string;
  readonly matched: boolean;
  readonly close: boolean;
}

export interface FoldSegment {
  readonly kind: MarkKind;
  readonly pieces: readonly FoldPiece[];
}

// WHY: mirrors src/reviewer/domain/search_fold.py; its tests hold the same cases: keep in step.
class SearchFold {
  static readonly MIN_WORD = 2;

  static readonly MAX_WORDS = 8;

  private static readonly APOSTROPHES = /['`´’‘ʼʹʻ]/gu;

  private static readonly MARKS = /\p{M}/gu;

  private static readonly WORD = /[\p{L}\p{N}]+/gu;

  private static readonly CYRILLIC = /\p{Script=Cyrillic}/u;

  private static readonly LATIN = 'iaceopxykmthb';

  private static readonly LOOK_ALIKES = 'іасеорхукмтнв';

  private static readonly MERGED: Readonly<Record<string, string>> = {
    ѣ: 'е',
    є: 'е',
    э: 'е',
    і: 'и',
    ы: 'и',
    ѵ: 'и',
    ѳ: 'ф',
    ґ: 'г',
    ў: 'у',
    ъ: '',
    ь: '',
    ß: 'ss',
    ł: 'l',
    ø: 'o',
    đ: 'd',
    æ: 'ae',
  };

  private static readonly MERGING = /[ѣєэіыѵѳґўъьßłøđæ]/gu;

  private static readonly PIECE = /[\p{L}\p{N}\p{M}'`´’‘ʼʹʻ]+|[^\p{L}\p{N}\p{M}'`´’‘ʼʹʻ]+/gu;

  private static readonly WORD_PIECE = /[\p{L}\p{N}\p{M}'`´’‘ʼʹʻ]+/gu;

  static fold(text: string): string {
    let found = text
      .replace(/__([\s\S]+?)__/g, '$1')
      .replace(/~~([\s\S]+?)~~/g, '$1')
      .replaceAll('[unreadable]', ' ');

    found = found.replace(SearchFold.APOSTROPHES, '');
    found = found.normalize('NFKD').replace(SearchFold.MARKS, '');
    found = found.toLowerCase();

    found = found.replace(SearchFold.WORD, (word) => (
      SearchFold.CYRILLIC.test(word) ? SearchFold.lookAlikes(word) : word));

    found = found.replace(SearchFold.MERGING, (letter) => SearchFold.MERGED[letter] ?? letter);
    found = found.replaceAll('еи', 'ии');

    return (found.match(SearchFold.WORD) ?? []).join(' ');
  }

  static words(query: string): string[] {
    return SearchFold.fold(query).split(' ').filter((word) => [...word].length >= SearchFold.MIN_WORD);
  }

  static finds(asked: readonly string[], value: string, match = Match.Exact): boolean {
    const own = SearchFold.fold(value).split(' ');

    return asked.length > 0
      && asked.every((word) => own.some((one) => SearchFit.fits(word, one, match)));
  }

  // WHY: the words of a folded piece against those asked: matched at all, and only closely.
  static fit(own: readonly string[], asked: readonly string[], match: Match) {
    const exact = own.some((one) => asked.some((word) => SearchFit.exact(word, one)));
    const fits = exact || own.some((one) => asked.some((word) => SearchFit.fits(word, one, match)));

    return { matched: fits, close: fits && !exact };
  }

  static pieces(text: string, asked: readonly string[], match = Match.Exact): FoldPiece[] {
    return (text.match(SearchFold.PIECE) ?? []).map((piece) => {
      const own = SearchFold.fold(piece).split(' ').filter(Boolean);

      return { text: piece, ...SearchFold.fit(own, asked, match) };
    });
  }

  static segments(value: string, asked: readonly string[], match = Match.Exact): FoldSegment[] {
    const parsed = MarkedText.parse(value);
    let plain = '';

    const starts = parsed.map((segment) => {
      const start = plain.length;
      plain += segment.kind === MarkKind.Unreadable ? ' ' : segment.text;

      return start;
    });

    const owner = new Array<number>(plain.length).fill(-1);
    const fits: { matched: boolean; close: boolean }[] = [];

    Array.from(plain.matchAll(SearchFold.WORD_PIECE)).forEach((found) => {
      const own = SearchFold.fold(found[0]).split(' ').filter(Boolean);
      fits.push(SearchFold.fit(own, asked, match));
      owner.fill(fits.length - 1, found.index, found.index + found[0].length);
    });

    return parsed.map((segment, index) => {
      if (segment.kind === MarkKind.Unreadable) {
        const pieces = [{ text: segment.text, matched: false, close: false }];

        return { kind: segment.kind, pieces };
      }

      const pieces: FoldPiece[] = [];
      const start = starts[index] ?? 0;
      let from = 0;

      for (let at = 1; at <= segment.text.length; at += 1) {
        if (at === segment.text.length || owner[start + at] !== owner[start + from]) {
          const word = owner[start + from] ?? -1;
          const text = segment.text.slice(from, at);
          const fit = fits[word];
          pieces.push({ text, matched: fit?.matched === true, close: fit?.close === true });
          from = at;
        }
      }

      return { kind: segment.kind, pieces };
    });
  }

  private static lookAlikes(word: string): string {
    return [...word].map((letter) => {
      const at = SearchFold.LATIN.indexOf(letter);

      return at === -1 ? letter : SearchFold.LOOK_ALIKES.charAt(at);
    }).join('');
  }
}

export default SearchFold;
