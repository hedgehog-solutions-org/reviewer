import { MarkKind, MarkedText, type Segment } from '@domain/marked-text';

const BRACKETED = new Set([MarkKind.Uncertain, MarkKind.Guess]);

const opening = (segment: Segment): number => (BRACKETED.has(segment.kind) ? 2 : 0);

const SPACE = /\s/;

// WHY: the page may hold runs of spaces the saved text makes one; places are carried across.
class ShownText {
  readonly text: string;

  private readonly domToRaw: number[] = [];

  private readonly rawToText: number[] = [];

  private readonly shown: readonly { start: number; raw: number; length: number; open: number }[];

  constructor(segments: readonly Segment[]) {
    const kept = segments.filter((segment) => segment.text);
    const raw = MarkedText.serialize(kept);
    let at = 0;

    kept.forEach((segment) => {
      this.domToRaw.push(...Array.from(
        { length: segment.text.length },
        (_, i) => at + opening(segment) + i,
      ));

      at += segment.text.length + 2 * opening(segment);
    });

    this.domToRaw.push(raw.length);
    const out: string[] = [];
    let inSpace = false;

    raw.split('').forEach((char) => {
      this.rawToText.push(out.length);

      if (!SPACE.test(char)) {
        out.push(char);
        inSpace = false;
      } else if (!inSpace && out.length > 0) {
        out.push(' ');
        inSpace = true;
      } else {
        inSpace = true;
      }
    });

    this.rawToText.push(out.length);

    if (out[out.length - 1] === ' ') {
      out.pop();
    }

    this.text = out.join('');
    let shownAt = 0;
    let rawAt = 0;

    this.shown = MarkedText.parse(this.text).map((segment) => {
      const open = opening(segment);

      const part = {
        start: shownAt, raw: rawAt, length: segment.text.length, open,
      };

      shownAt += segment.text.length;
      rawAt += segment.text.length + 2 * open;

      return part;
    });
  }

  get length(): number {
    return this.domToRaw.length - 1;
  }

  toText(domOffset: number): number {
    const dom = Math.min(Math.max(domOffset, 0), this.length);
    const at = Math.min(this.rawToText[this.domToRaw[dom] ?? 0] ?? 0, this.text.length);
    const part = this.shown.find((each) => at < each.raw + each.length + 2 * each.open);

    if (!part) {
      return this.shown.reduce((sum, each) => sum + each.length, 0);
    }

    return part.start + Math.min(Math.max(at - part.raw - part.open, 0), part.length);
  }

  toDom(textOffset: number): number {
    let dom = 0;

    while (dom < this.length && this.toText(dom) < textOffset) {
      dom += 1;
    }

    return dom;
  }
}

export default ShownText;
