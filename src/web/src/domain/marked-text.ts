import Enums from './enums';

export enum MarkKind {
  Text = 'text',
  Uncertain = 'uncertain',
  Guess = 'guess',
  Unreadable = 'unreadable',
}

export interface Segment {
  readonly kind: MarkKind;
  readonly text: string;
}

export interface MarkupNode {
  readonly nodeType: number;
  readonly textContent: string | null;
  readonly childNodes: ArrayLike<MarkupNode>;
  readonly tagName?: string;
  readonly classList?: { contains(name: string): boolean };
  readonly dataset?: { readonly kind?: string };
}

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;
const BLOCKS = new Set(['DIV', 'P']);

export class MarkedText {
  static readonly UNREADABLE = '[unreadable]';

  static readonly MARK_CLASS = 'mark';

  // WHY: the same regex lives in src/reviewer/domain/markers.py (MARKER); keep the two in step.
  private static readonly MARK = /__(.+?)__|~~(.+?)~~|\[unreadable\]/g;

  static parse(text: string): Segment[] {
    const segments: Segment[] = [];
    let last = 0;

    Array.from(text.matchAll(MarkedText.MARK)).forEach((match) => {
      const [whole, uncertain, guess] = match;

      if (match.index > last) {
        segments.push({ kind: MarkKind.Text, text: text.slice(last, match.index) });
      }

      if (uncertain !== undefined) {
        segments.push({ kind: MarkKind.Uncertain, text: uncertain });
      } else if (guess !== undefined) {
        segments.push({ kind: MarkKind.Guess, text: guess });
      } else {
        segments.push({ kind: MarkKind.Unreadable, text: MarkedText.UNREADABLE });
      }

      last = match.index + whole.length;
    });

    if (last < text.length) {
      segments.push({ kind: MarkKind.Text, text: text.slice(last) });
    }

    return segments;
  }

  static serialize(segments: readonly Segment[]): string {
    return segments.filter((segment) => segment.text).map((segment) => {
      if (segment.kind === MarkKind.Uncertain) {
        return `__${segment.text}__`;
      }

      if (segment.kind === MarkKind.Guess) {
        return `~~${segment.text}~~`;
      }

      return segment.text;
    }).join('');
  }

  static count(text: string): number {
    return Array.from(text.matchAll(MarkedText.MARK)).length;
  }

  static normalise(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
  }

  static fromDom(root: MarkupNode): Segment[] {
    const segments: Segment[] = [];

    const push = (kind: MarkKind, text: string | null): void => {
      if (text) {
        segments.push({ kind, text });
      }
    };

    const walk = (node: MarkupNode): void => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === TEXT_NODE) {
          push(MarkKind.Text, child.textContent);
        } else if (child.nodeType === ELEMENT_NODE) {
          if (child.classList?.contains(MarkedText.MARK_CLASS)) {
            push(MarkedText.kindOf(child.dataset?.kind), child.textContent);
          } else if (child.tagName === 'BR') {
            push(MarkKind.Text, ' ');
          } else {
            if (BLOCKS.has(child.tagName ?? '')) {
              push(MarkKind.Text, ' ');
            }

            walk(child);
          }
        }
      });
    };

    walk(root);

    return segments;
  }

  static kindOf(value: string | undefined): MarkKind {
    return Enums.parse(MarkKind, value) ?? MarkKind.Text;
  }
}
