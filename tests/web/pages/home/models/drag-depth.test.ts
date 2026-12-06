import { describe, expect, it } from 'vitest';
import DragDepth from '@pages/home/models/drag-depth';

describe('the folder dragged over the window', () => {
  it('is over the window from the first element it enters', () => {
    expect(DragDepth.isOver(DragDepth.enter(0))).toBe(true);
  });

  it('is still over the window after it leaves one of two elements it entered', () => {
    expect(DragDepth.isOver(DragDepth.leave(DragDepth.enter(DragDepth.enter(0))))).toBe(true);
  });

  it('is off the window when it has left every element it entered', () => {
    expect(DragDepth.isOver(DragDepth.leave(DragDepth.enter(0)))).toBe(false);
  });

  it('is off the window when more leaves than enters were seen', () => {
    expect(DragDepth.leave(0)).toBe(0);
  });

  it('is off the window once the drop ends it', () => {
    expect(DragDepth.isOver(DragDepth.end())).toBe(false);
  });
});
