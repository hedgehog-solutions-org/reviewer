import type { ComponentChildren } from 'preact';
import CheckIcon from '@components/icons/check';

export enum MenuItemKind {
  Checkbox = 'menuitemcheckbox',
  Radio = 'menuitemradio',
}

interface Props {
  kind: MenuItemKind;
  label: string;
  checked: boolean;
  lead?: ComponentChildren;
  name?: ComponentChildren;
  note?: string;
  count?: number | null;
  className?: string;
  onChoose(): void;
}

// WHY: one choice of a popover's list: ticked or not, or one of a set; named by its label alone.
const MenuItem = ({
  kind, label, checked, lead, name, note, count, className, onChoose,
}: Props) => {
  const mark = kind === MenuItemKind.Checkbox ? 'popover__check' : 'popover__radio';

  return (
    <button
      className={['popover__item', checked && 'popover__item--on', className].filter(Boolean).join(' ')}
      type="button"
      role={kind}
      aria-checked={checked ? 'true' : 'false'}
      aria-label={label}
      onClick={onChoose}
    >
      <span className={`${mark}${checked ? ` ${mark}--on` : ''}`} aria-hidden="true">
        {checked && kind === MenuItemKind.Checkbox && <CheckIcon className="popover__tick" />}
      </span>

      {lead}

      <span className="popover__item-main">
        <span className="popover__item-name">{name ?? label}</span>
        {note && <span className="popover__item-note">{note}</span>}
      </span>

      {count !== undefined && <span className="popover__item-count">{count ?? ''}</span>}
    </button>
  );
};

export default MenuItem;
