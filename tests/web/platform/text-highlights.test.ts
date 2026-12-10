import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import TextHighlights from '@platform/text-highlights';
import { fakeHighlights } from '../support/fake-highlights';

const withHighlights = fakeHighlights;

describe('TextHighlights', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws the ranges under a name, and under another name apart', () => {
    const highlights = withHighlights();
    const range = document.createRange();
    TextHighlights.show('find', [range]);
    TextHighlights.show('find-current', [range, range]);
    expect(highlights.get('find')?.ranges).toEqual([range]);
    expect(highlights.get('find-current')?.ranges).toHaveLength(2);
  });

  it('draws as many ranges as a long book has matches', () => {
    const highlights = withHighlights();

    const range = new StaticRange({
      startContainer: document.body, startOffset: 0, endContainer: document.body, endOffset: 0,
    });

    TextHighlights.show('find', Array.from({ length: 200_000 }, () => range));
    expect(highlights.get('find')?.ranges).toHaveLength(200_000);
  });

  it('draws nothing under a name with no ranges, or cleared', () => {
    const highlights = withHighlights();
    TextHighlights.show('find', [document.createRange()]);
    TextHighlights.show('find', []);
    expect(highlights.has('find')).toBe(false);
    TextHighlights.show('find', [document.createRange()]);
    TextHighlights.clear('find');
    expect(highlights.has('find')).toBe(false);
  });

  it('where the web view has no highlights, leaves the text as it is', () => {
    expect(TextHighlights.supported).toBe(false);
    expect(() => TextHighlights.show('find', [document.createRange()])).not.toThrow();
    expect(() => TextHighlights.clear('find')).not.toThrow();
  });
});
