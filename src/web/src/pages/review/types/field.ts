import type { ComponentChildren } from 'preact';

export interface Said {
  readonly problems: readonly string[] | undefined;
  readonly note: string | undefined;
}

export interface FieldProps {
  readonly slot: string;
  readonly label: string;
  readonly children: ComponentChildren;
  readonly required?: boolean;
  readonly wide?: boolean;
  readonly name?: string;
}

export interface InputProps {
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
