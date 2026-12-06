import type { Archive } from '@domain/repository';

export enum DetailsField {
  Title = 'title',
  Place = 'place',
  Description = 'description',
  ArchiveName = 'archive.name',
  Fonds = 'archive.fonds',
  Inventory = 'archive.inventory',
  File = 'archive.file',
  YearFrom = 'yearFrom',
  YearTo = 'yearTo',
  Language = 'language',
  Authors = 'authors',
  License = 'license',
  LicenseUrl = 'licenseUrl',
  ScanSource = 'scanSource',
}

export enum PartDetail {
  Title = 'title',
  Place = 'place',
  YearFrom = 'yearFrom',
  YearTo = 'yearTo',
}

export enum AuthorKey {
  Name = 'name',
  Email = 'email',
  Url = 'url',
  Role = 'role',
}

export enum ScanSourceKey {
  Name = 'name',
  Url = 'url',
  IdPattern = 'idPattern',
  UrlTemplate = 'urlTemplate',
}

export enum DetailsCheck {
  Required = 'detailsRequired',
  WholeYear = 'detailsWholeYear',
  YearsOrder = 'detailsYearsOrder',
  PartYearsTogether = 'detailsPartYearsTogether',
  PartYearsOutside = 'detailsPartYearsOutside',
  ArchiveName = 'detailsArchiveName',
  AuthorName = 'detailsAuthorName',
  AuthorEmail = 'detailsAuthorEmail',
  NoAuthors = 'detailsNoAuthors',
  LicenseUrl = 'detailsLicenseUrl',
  Language = 'detailsLanguage',
  ScanSourceName = 'detailsScanSourceName',
  ControlCharacter = 'detailsControlCharacter',
  TooLong = 'detailsTooLong',
}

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

export const TOP: Where = { field: null, part: null, author: null };

export const BOOK_TEXT: readonly DetailsField[] = [
  DetailsField.Title, DetailsField.Place, DetailsField.Description, DetailsField.YearFrom,
  DetailsField.YearTo, DetailsField.License, DetailsField.LicenseUrl,
];

export const ARCHIVE: readonly (readonly [DetailsField, keyof Archive])[] = [
  [DetailsField.ArchiveName, 'name'],
  [DetailsField.Fonds, 'fonds'],
  [DetailsField.Inventory, 'inventory'],
  [DetailsField.File, 'file'],
];

export const AUTHOR_KEYS: readonly AuthorKey[] = Object.values(AuthorKey);
export const PART_KEYS: readonly PartDetail[] = Object.values(PartDetail);
export const SCAN_SOURCE_KEYS: readonly ScanSourceKey[] = Object.values(ScanSourceKey);
