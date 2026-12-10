// WHY: a web view older than Safari 17.2 has no highlights: there the text is left as it is.
class TextHighlights {
  static get supported(): boolean {
    return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
  }

  static show(name: string, ranges: readonly AbstractRange[]): void {
    if (!TextHighlights.supported) {
      return;
    }

    if (ranges.length === 0) {
      CSS.highlights.delete(name);

      return;
    }

    // WHY: added one by one: a long book has more matches than a call takes arguments.
    const highlight = new Highlight();
    ranges.forEach((range) => highlight.add(range));
    CSS.highlights.set(name, highlight);
  }

  static clear(name: string): void {
    TextHighlights.show(name, []);
  }
}

export default TextHighlights;
