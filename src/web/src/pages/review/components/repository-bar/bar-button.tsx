import type { ComponentChildren } from 'preact';
import { tip } from '@components/tooltip/tip';

interface ButtonProps {
  readonly kind: string;
  readonly shown: boolean;
  readonly enabled: boolean;
  readonly said?: string | undefined;
  readonly title?: string | undefined;
  readonly modifiers?: Readonly<Record<string, boolean>>;
  readonly children: ComponentChildren;
  onPress?(button: HTMLButtonElement): void;
}

const BarButton = ({
  kind, shown, enabled, said, title = said, modifiers = {}, children, onPress,
}: ButtonProps) => {
  const on = Object.keys(modifiers).filter((name) => modifiers[name]);

  const className = ['repository-bar__button', `repository-bar__button--${kind}`]
    .concat(on.map((name) => `repository-bar__button--${name}`)).join(' ');

  return (
    <button
      className={className}
      type="button"
      hidden={!shown}
      disabled={!enabled}
      aria-label={said}
      {...tip(title)}
      // WHY: the value being edited keeps the focus: the action saves it first.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => onPress?.(event.currentTarget)}
    >
      {children}
    </button>
  );
};

export default BarButton;
