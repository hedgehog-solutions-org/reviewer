import type Direction from '@domain/direction';
import { MarkedText } from '@domain/marked-text';
import type { FindAnchor, FindMatch } from '@typings/find';
import type { TextRange, ValueText } from '@typings/issue-slots';

class FindModel {
  static readonly MAX_QUERY = 200;

  // WHY: a place in the lowered text is the same place in the text: a letter that grows is kept.
  private static lowered(text: string): string {
    return Array.from(text, (letter) => {
      const lower = letter.toLowerCase();

      return lower.length === letter.length ? lower : letter;
    }).join('');
  }

  static shown(text: string): string {
    return MarkedText.parse(text).map((segment) => segment.text).join('');
  }

  static seed(selected: string): string {
    const text = selected.trim();

    return text.length > FindModel.MAX_QUERY || /[\r\n]/.test(text) ? '' : text;
  }

  private static places(within: string, wanted: string): TextRange[] {
    const found: TextRange[] = [];
    let at = wanted ? within.indexOf(wanted) : -1;

    while (at !== -1) {
      found.push({ start: at, end: at + wanted.length });
      at = within.indexOf(wanted, at + wanted.length);
    }

    return found;
  }

  static ranges(shown: string, query: string): TextRange[] {
    return FindModel.places(FindModel.lowered(shown), FindModel.lowered(query));
  }

  // WHY: a long book is read once, not on each letter typed: a new text only looks through it.
  static read(values: readonly ValueText[]): ValueText[] {
    return values.map(({ record, key, text }) => ({
      record, key, text: FindModel.lowered(FindModel.shown(text)),
    }));
  }

  static matches(read: readonly ValueText[], query: string): FindMatch[] {
    const wanted = FindModel.lowered(query);

    if (!wanted) {
      return [];
    }

    return read.flatMap(({ record, key, text }, value) => (
      FindModel.places(text, wanted).map((range, nth) => ({
        record, key, value, nth, ...range,
      }))));
  }

  static anchorOf(match: FindMatch): FindAnchor {
    return { record: match.record, value: match.value, start: match.start };
  }

  static from(matches: readonly FindMatch[], anchor: FindAnchor): number {
    const at = matches.findIndex((match) => (
      match.record > anchor.record || (match.record === anchor.record && (
        match.value > anchor.value || (match.value === anchor.value && match.start >= anchor.start)
      ))));

    return at === -1 && matches.length > 0 ? 0 : at;
  }

  static step(at: number, count: number, direction: Direction): number {
    return count > 0 ? (at + direction + count) % count : -1;
  }
}

export default FindModel;
