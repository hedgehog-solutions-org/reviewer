export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface View extends Size, Point {
  readonly scale: number;
}

export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 8;
const WHEEL_SPEED = 0.0025;

export const noView: View = {
  scale: 1, x: 0, y: 0, width: 0, height: 0,
};

export const fit = (image: Size, pane: Size): View => {
  const scale = Math.min(pane.width / image.width, pane.height / image.height);

  return {
    scale,
    x: (pane.width - image.width * scale) / 2,
    y: (pane.height - image.height * scale) / 2,
    width: image.width,
    height: image.height,
  };
};

export const zoomAt = (view: View, point: Point, factor: number): View => {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.scale * factor));
  const ratio = scale / view.scale;

  return {
    ...view,
    scale,
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
  };
};

export const pan = (view: View, dx: number, dy: number): View => ({
  ...view,
  x: view.x + dx,
  y: view.y + dy,
});

export const wheelFactor = (deltaY: number): number => Math.exp(-deltaY * WHEEL_SPEED);

export const transformOf = ({ x, y, scale }: View): string => (
  `translate(${x}px, ${y}px) scale(${scale})`
);
