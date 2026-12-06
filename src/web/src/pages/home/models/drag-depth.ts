// WHY: dragenter and dragleave fire for every element the pointer crosses, so the depth is counted.
const DragDepth = {
  enter: (depth: number): number => depth + 1,
  leave: (depth: number): number => Math.max(0, depth - 1),
  end: (): number => 0,
  isOver: (depth: number): boolean => depth > 0,
};

export default DragDepth;
