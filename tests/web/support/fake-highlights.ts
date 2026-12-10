import { vi } from 'vitest';

class FakeHighlight {
  readonly ranges: AbstractRange[] = [];

  add(range: AbstractRange): void {
    this.ranges.push(range);
  }
}

export type FakeHighlights = Map<string, FakeHighlight>;

// WHY: jsdom has no highlights; `vi.unstubAllGlobals()` takes these away again.
export const fakeHighlights = (): FakeHighlights => {
  const highlights: FakeHighlights = new Map();
  vi.stubGlobal('CSS', { highlights });
  vi.stubGlobal('Highlight', FakeHighlight);

  return highlights;
};

const textOf = (range: AbstractRange): string => {
  const live = document.createRange();
  live.setStart(range.startContainer, range.startOffset);
  live.setEnd(range.endContainer, range.endOffset);

  return live.toString();
};

export const drawn = (highlights: FakeHighlights, name: string): string[] => (
  (highlights.get(name)?.ranges ?? []).map(textOf)
);
