import type { ComponentChildren, Ref } from 'preact';
import ChevronDownIcon from '@components/icons/chevron-down';
import CrossIcon from '@components/icons/cross';
import type { PopoverRole } from '@components/popover';
import { labelTip } from '@components/tooltip/tip';

interface Props {
  icon: ComponentChildren;
  label: string;
  value: string | null;
  popup: PopoverRole;
  open: boolean;
  clearLabel: string;
  className?: string;
  buttonRef: Ref<HTMLButtonElement>;
  disabled?: boolean;
  onToggle(): void;
  onClear(): void;
}

// WHY: a filter that opens its popover: its name while it is not set; set, its value and a cross.
const Chip = ({
  icon, label, value, popup, open, clearLabel, className, buttonRef, disabled, onToggle, onClear,
}: Props) => {
  const set = value !== null;

  const classes = [
    'chip', set && 'chip--set', open && 'chip--open', className,
  ].filter(Boolean).join(' ');

  return (
    <span className={classes}>
      <button
        ref={buttonRef}
        className="chip__button"
        type="button"
        aria-haspopup={popup}
        aria-expanded={open ? 'true' : 'false'}
        disabled={disabled}
        onClick={onToggle}
      >
        <span className="chip__icon" aria-hidden="true">{icon}</span>
        <span className="chip__text">{value ?? label}</span>
        {!set && <ChevronDownIcon className="chip__down" />}
      </button>

      {set && (
        <button
          className="chip__clear"
          type="button"
          {...labelTip(clearLabel)}
          disabled={disabled}
          onClick={onClear}
        >
          <CrossIcon className="chip__cross" />
        </button>
      )}
    </span>
  );
};

export default Chip;
