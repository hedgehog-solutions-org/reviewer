import type CaretPlace from '@platform/caret-place';

export interface Letters {
  readonly shown: boolean;
  readonly place: CaretPlace | null;
  readonly copied: string | null;
  toggle(): void;
  hide(): void;
  pick(letter: string): void;
}
