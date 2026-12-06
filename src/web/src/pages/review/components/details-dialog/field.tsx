import type { ComponentChildren } from 'preact';
import { useDetails } from '@contexts/details';
import { TEXT_MAX } from '@models/details/details-model';

// WHY: as the old page's fields: names and codes are not words a spell checker knows.
const UNCHECKED = { spellcheck: false } as const;

export interface Said {
  readonly problems: readonly string[] | undefined;
  readonly note: string | undefined;
}

export const useSaid = (slot: string): Said => {
  const { form } = useDetails();

  return { problems: form?.problems[slot], note: form?.notes[slot] };
};

export const Problem = ({ lines }: { lines: readonly string[] | undefined }) => (
  <span className="details__problem" role="alert" hidden={!lines}>{lines?.join('\n') ?? ''}</span>
);

export const Required = () => (
  <>
    {' '}
    <span className="details__required" aria-hidden="true">*</span>
  </>
);

interface FieldProps {
  readonly slot: string;
  readonly label: string;
  readonly children: ComponentChildren;
  readonly required?: boolean;
  readonly wide?: boolean;
  readonly name?: string;
}

export const Field = ({
  slot, label, children, required = false, wide = false, name,
}: FieldProps) => {
  const { problems, note } = useSaid(slot);
  const classes = ['details__field'];

  if (wide) {
    classes.push('details__field--wide');
  }

  if (problems) {
    classes.push('details__field--invalid');
  }

  return (
    <div className={classes.join(' ')} data-field={name}>
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="details__control">
        <span className="details__label">
          <span>{label}</span>
          {required && <Required />}
        </span>
        {children}
      </label>
      <Problem lines={problems} />
      <span className="details__note" hidden={!note}>{note ?? ''}</span>
    </div>
  );
};

interface InputProps {
  readonly slot: string;
  readonly value: string;
  onValue(value: string): void;
  readonly className?: string;
  readonly email?: boolean;
  readonly placeholder?: string | undefined;
  readonly title?: string;
  readonly readOnly?: boolean;
  readonly year?: boolean;
  readonly hidden?: boolean;
}

export const TextInput = ({
  slot, value, onValue, className, email, placeholder, title, readOnly, year, hidden,
}: InputProps) => {
  const { problems } = useSaid(slot);

  const attributes = {
    className: className ? `details__input ${className}` : 'details__input',
    ...UNCHECKED,
    autoComplete: 'off',
    maxLength: year ? 4 : TEXT_MAX,
    inputMode: year ? 'numeric' as const : undefined,
    placeholder,
    title,
    readOnly,
    hidden,
    'aria-invalid': problems ? 'true' as const : undefined,
    value,
    onInput: (event: { currentTarget: HTMLInputElement }) => onValue(event.currentTarget.value),
  };

  return email ? <input type="email" {...attributes} /> : <input type="text" {...attributes} />;
};
