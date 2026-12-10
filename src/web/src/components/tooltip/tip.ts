export const TIP_ATTRIBUTE = 'data-tip';

interface TipAttributes {
  readonly 'data-tip'?: string;
}

interface LabelTipAttributes extends TipAttributes {
  readonly 'aria-label'?: string;
}

// WHY: the words a title showed on hover; the one tooltip of the page (./index) shows them now.
export const tip = (text: string | null | undefined): TipAttributes => (
  text ? { [TIP_ATTRIBUTE]: text } : {}
);

// WHY: a control with no words of its own was named by its title: its tip names it now.
export const labelTip = (text: string | null | undefined): LabelTipAttributes => (
  text ? { [TIP_ATTRIBUTE]: text, 'aria-label': text } : {}
);
