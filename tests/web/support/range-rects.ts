export interface Edges {
  top: number;
  bottom: number;
}

// WHY: jsdom lays nothing out and gives a range no rectangle: it is where the test says.
const rangeRects = (edges: Edges): (() => void) => {
  Range.prototype.getBoundingClientRect = () => edges as DOMRect;

  return () => {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  };
};

export default rangeRects;
