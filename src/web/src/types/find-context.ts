import type Direction from '@domain/direction';
import type { FindMatch } from './find';

export interface Find {
  readonly shown: boolean;
  readonly query: string;
  readonly count: number;
  readonly position: number;
  readonly current: FindMatch | null;
  readonly asked: number;
  readonly moved: number;
  open(): void;
  close(): void;
  setQuery(text: string): void;
  step(direction: Direction): void;
}
