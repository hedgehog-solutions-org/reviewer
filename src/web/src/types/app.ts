import type Theme from '@domain/app';
import type { UnusableReason } from '@domain/book';
import type { SignInNeed } from '@domain/sync';
import type { BookSummary } from './repository';
import type { Pulled } from './sync';

export interface Refusal {
  readonly error?: string | undefined;
  readonly spec?: string | undefined;
  readonly supported?: number | undefined;
  readonly unusable?: UnusableReason | string | undefined;
  readonly code?: string | undefined;
  readonly need?: SignInNeed | string | undefined;
  readonly details?: Readonly<Record<string, unknown>> | undefined;
  readonly books?: readonly BookSummary[] | undefined;
  readonly file?: string | undefined;
  readonly address?: string | undefined;
  readonly name?: string | null | undefined;
  readonly listed?: boolean | undefined;
  readonly repository?: string | undefined;
  readonly problems?: readonly string[] | undefined;
  readonly reread?: boolean | undefined;
  readonly pulledFirst?: Pulled | undefined;
}

export interface Place {
  readonly book: string;
  readonly record: string;
}

export interface RecentFolder {
  readonly path: string;
  readonly name: string;
  readonly exists: boolean;
}

export interface Identity {
  readonly name: string;
  readonly email: string;
}

export interface AppState {
  readonly folder: string | null;
  readonly name: string | null;
  readonly position: Place | null;
  theme: Theme;
  readonly language: string;
  readonly split: number;
  readonly identity: Identity;
  readonly version: string;
  readonly spec: string;
  readonly desktop: boolean;
  readonly updates: boolean;
  readonly recent: readonly RecentFolder[];
}

export interface SettingsChange {
  readonly theme?: Theme | undefined;
  readonly language?: string | undefined;
  readonly split?: number | undefined;
  readonly identity?: Identity | undefined;
}
