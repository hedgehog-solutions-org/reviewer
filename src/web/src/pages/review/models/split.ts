export const MIN_SHARE = 0.1;
export const MAX_SHARE = 0.9;
export const HALF = 0.5;
const PERCENT = 100;
const MILLI = 1000;

export interface Grab {
  readonly pointerX: number;
  readonly grip: number;
  readonly left: number;
  readonly width: number;
}

const clamp = (share: number): number => Math.min(MAX_SHARE, Math.max(MIN_SHARE, share));

export const widthOf = (share: number): string => `${clamp(share) * PERCENT}%`;

export const shareAt = ({
  pointerX, grip, left, width,
}: Grab): number => clamp((pointerX - grip - left) / width);

export const shareLanded = (scanWidth: number, panesWidth: number): number | null => {
  const share = Math.round((scanWidth / panesWidth) * MILLI) / MILLI;

  return share > 0 && share < 1 ? share : null;
};
