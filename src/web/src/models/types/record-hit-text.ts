import type { RecordType } from '@domain/book';
import type { RecordHit } from '@typings/repository';

export interface HitValue {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly matched: boolean;
}

export interface HitLines {
  readonly key: string;
  readonly headline: string;
  readonly type: RecordType;
  readonly typeWord: string;
  readonly close: boolean;
  readonly values: readonly HitValue[];
  readonly notReviewed: boolean;
  readonly last: string;
}

export interface HitGroup {
  readonly book: RecordHit['book'];
  readonly hits: readonly RecordHit[];
}

export interface BookHeading {
  readonly title: string;
  readonly detail: string;
}
