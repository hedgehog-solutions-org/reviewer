import type { Field } from './book';
import type { Archive } from './repository';

export interface DetailsAuthor {
  readonly name: string;
  readonly email: string;
  readonly url?: string | undefined;
  readonly role?: string | undefined;
}

export interface DetailsScanSource {
  readonly name: string;
  readonly url?: string | undefined;
  readonly idPattern?: string | undefined;
  readonly urlTemplate?: string | undefined;
}

export interface DetailsHeader {
  readonly place?: string | undefined;
  readonly archive?: Archive | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly yearFrom?: number | undefined;
  readonly yearTo?: number | undefined;
  readonly language?: readonly string[] | undefined;
  readonly authors?: readonly DetailsAuthor[] | undefined;
  readonly license?: string | undefined;
  readonly licenseUrl?: string | undefined;
  readonly scanSource?: DetailsScanSource | undefined;
}

export interface PartDetails {
  readonly title?: string | undefined;
  readonly place?: string | undefined;
  readonly yearFrom?: number | undefined;
  readonly yearTo?: number | undefined;
}

export interface DetailsPart extends PartDetails {
  readonly id: string;
  readonly fields: readonly Field[];
}

export interface BookDetails {
  readonly header: DetailsHeader;
  readonly parts: readonly DetailsPart[];
  readonly readOnly: Readonly<Record<string, unknown>>;
  readonly version: string;
  readonly credited: readonly number[];
  readonly problems?: readonly string[] | undefined;
}

export interface DetailsChange {
  readonly version: string;
  readonly header: DetailsHeader;
  readonly parts: Readonly<Record<string, PartDetails>>;
}
