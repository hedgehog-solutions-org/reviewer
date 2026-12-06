import { describe, expect, it } from 'vitest';

import type { Part } from '@typings/book';
import RecordNumber from '@models/record-number';

const PARTS: readonly Part[] = [
  {
    id: 'a',
    fields: [],
    records: [{
      id: 'r1', no: '7', scans: [], fields: {},
    }],
  },
  {
    id: 'b',
    fields: [],
    records: [{ id: 'r2', scans: [], fields: {} }, {
      id: 'r3', no: '', scans: [], fields: {},
    }],
  },
];

describe('RecordNumber', () => {
  it('a record is numbered by the number its card shows, in whichever part it is', () => {
    expect(RecordNumber.of(PARTS, 'r1')).toBe('7');
  });

  it('a record with no number, an empty one, or one the parts do not hold has none', () => {
    expect(RecordNumber.of(PARTS, 'r2')).toBeNull();
    expect(RecordNumber.of(PARTS, 'r3')).toBeNull();
    expect(RecordNumber.of(PARTS, 'zz')).toBeNull();
  });
});
