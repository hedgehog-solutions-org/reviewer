import {
  Component, type ComponentType, type FunctionComponent, h,
} from 'preact';

const sameProps = (before: object, after: object): boolean => {
  const entries = Object.entries(before);

  return entries.length === Object.keys(after).length
    && entries.every(([key, value]) => Object.is(value, Reflect.get(after, key)));
};

const memo = <P extends object, Compared extends object = object>(
  draw: FunctionComponent<P>,
): ComponentType<P & Compared> => class Memo extends Component<P & Compared> {
  shouldComponentUpdate(next: P & Compared): boolean {
    return !sameProps(this.props, next);
  }

  render() {
    return h(draw, this.props);
  }
};

export default memo;
