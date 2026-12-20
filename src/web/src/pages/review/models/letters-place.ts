export enum LettersAnchor {
  Caret = 'caret',
  Button = 'button',
}

export interface AnchorBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Box {
  readonly width: number;
  readonly height: number;
}

export interface LettersPlace {
  readonly left: number;
  readonly top: number;
}

export const LETTERS_GAP = 6;
export const LETTERS_MARGIN = 8;
// WHY: the table starts a little left of the caret, so the caret stays in sight over its first key.
export const CARET_LEAD = 24;

// WHY: under the caret, or under the button on its right edge; above when there is no room below.
const placeLetters = (
  anchor: AnchorBox,
  at: LettersAnchor,
  table: Box,
  viewport: Box,
): LettersPlace => {
  const below = anchor.bottom + LETTERS_GAP;
  const fitsBelow = below + table.height <= viewport.height - LETTERS_MARGIN;
  const above = anchor.top - LETTERS_GAP - table.height;
  const top = fitsBelow || above < LETTERS_MARGIN ? below : above;
  const wanted = at === LettersAnchor.Caret ? anchor.left - CARET_LEAD : anchor.right - table.width;
  const widest = viewport.width - LETTERS_MARGIN - table.width;

  return {
    left: Math.round(Math.max(LETTERS_MARGIN, Math.min(wanted, widest))),
    top: Math.round(top),
  };
};

export default placeLetters;
