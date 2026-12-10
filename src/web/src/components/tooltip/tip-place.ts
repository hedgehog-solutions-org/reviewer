export enum TipSide {
  Below = 'below',
  Above = 'above',
}

export interface TipPlace {
  readonly side: TipSide;
  readonly left: number;
  readonly top: number;
}

interface Box {
  readonly width: number;
  readonly height: number;
}

interface TriggerBox extends Box {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

export const TIP_GAP = 6;
export const TIP_MARGIN = 8;

// WHY: below its trigger and centred, above when the room below is short, never past an edge.
const placeTip = (trigger: TriggerBox, tip: Box, viewport: Box): TipPlace => {
  const below = trigger.bottom + TIP_GAP;
  const fitsBelow = below + tip.height <= viewport.height - TIP_MARGIN;
  const roomierAbove = trigger.top > viewport.height - trigger.bottom;
  const side = fitsBelow || !roomierAbove ? TipSide.Below : TipSide.Above;
  const centred = trigger.left + trigger.width / 2 - tip.width / 2;
  const left = Math.max(TIP_MARGIN, Math.min(centred, viewport.width - TIP_MARGIN - tip.width));

  return {
    side,
    left: Math.floor(left),
    top: Math.round(side === TipSide.Below ? below : trigger.top - TIP_GAP - tip.height),
  };
};

export default placeTip;
