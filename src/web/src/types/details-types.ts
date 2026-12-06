import type {
  DetailsField, DetailsCheck, PartDetail, ScanSourceKey,
} from '@models/details/details-types';

export interface DetailsNote {
  readonly field: DetailsField | null;
  readonly part: string | null;
  readonly author: number | null;
  readonly key: string | null;
  readonly disk: string;
}

export interface DetailsProblem {
  readonly field: DetailsField | null;
  readonly part: string | null;
  readonly author: number | null;
  readonly check: DetailsCheck | null;
  readonly text: string;
}

export interface AuthorRow {
  name: string;
  email: string;
  url: string;
  role: string;
  readonly credited: boolean;
}

export type PartRow = Record<PartDetail, string>;

export interface Snapshot {
  readonly text: ReadonlyMap<DetailsField, string>;
  readonly source: Readonly<Record<ScanSourceKey, string>>;
  readonly rows: readonly Readonly<AuthorRow>[];
  readonly parts: ReadonlyMap<string, Readonly<PartRow>>;
}

export interface Where {
  readonly field: DetailsField | null;
  readonly part: string | null;
  readonly author: number | null;
}

export interface DetailsState {
  readonly text: Map<DetailsField, string>;
  readonly source: Record<ScanSourceKey, string>;
  readonly rows: AuthorRow[];
  readonly partRows: Map<string, PartRow>;
  readonly start: Snapshot;
  readonly reshaped: boolean;
  reshape(reshaped: boolean): void;
}
