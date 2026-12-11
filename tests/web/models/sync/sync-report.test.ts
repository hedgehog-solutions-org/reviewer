import { describe, expect, it } from 'vitest';

import type { Pushed } from '@typings/sync';
import { Translator } from '@i18n/translator';
import { Language } from '@i18n/dictionary';
import SyncReport from '@models/sync/sync-report';
import { t, tc } from '../../support/words';
import { tcu, tu } from '../../support/ukrainian-words';

const report = new SyncReport(new Translator());
const ukrainianReport = new SyncReport(new Translator(Language.Ukrainian));

const PART = 'Births';
const PART_TITLE = 'Народження';
const REPOSITORY = 'Example';
const WHAT_WENT_WRONG = 'Not pushed: the repository cannot be reached';
const REFUSAL = 'The record is not valid.';

const pushed = (more: Partial<Pushed> = {}): Pushed => ({
  sent: 0, applied: 0, refused: [], withdrawn: 0, needsPull: false, ...more,
});

const said = (...items: string[]): string => items.join(' · ');

const counted = (count: number, key: string): string => `${count} ${tc(count, key)}`;

const countedUkrainian = (count: number, key: string): string => `${count} ${tcu(count, key)}`;

const pulledLine = (updated: number): string => t('pulled', { records: counted(updated, 'record') });

const sentLine = (count: number): string => t('pushedSent', { changes: counted(count, 'change') });

const statusReset = (part: string): string => t('pulledStatusReset', { part });

const keptPart = (part: string): string => t('pulledPartKept', { part });

const appliedLine = (count: number): string => t('pushedApplied', { count });

describe('SyncReport', () => {
  it('a pull says how many records it updated, its conflicts and the statuses put back', () => {
    expect(report.pulled({ updated: 3, conflicts: 0, statusReset: [] })).toBe(pulledLine(3));
    expect(report.pulled({ updated: 1, conflicts: 0, statusReset: [] })).toBe(pulledLine(1));

    expect(report.pulled({ updated: 3, conflicts: 1, statusReset: [PART] }))
      .toBe(said(pulledLine(3), counted(1, 'conflict'), statusReset(PART)));

    expect(report.pulled({ updated: 0, conflicts: 2, statusReset: [] }))
      .toBe(said(pulledLine(0), counted(2, 'conflict')));

    expect(report.pulled({ updated: 0, conflicts: 0, statusReset: [] })).toBe(t('pulledNothing'));
  });

  it('a push says how many changes it sent, or that there was nothing to send', () => {
    expect(report.pushed(pushed({ sent: 5 }))).toBe(sentLine(5));
    expect(report.pushed(pushed())).toBe(t('pushedNothing'));
  });

  it('a push says how many suggestions it withdrew', () => {
    expect(report.pushed(pushed({ withdrawn: 2 })))
      .toBe(t('pushedWithdrawn', { suggestions: counted(2, 'suggestion') }));
  });

  it('a refusal code the page knows is said in the page’s words: behind says pull first', () => {
    expect(report.pushed(pushed({
      sent: 4,
      needsPull: true,
      refused: [{ record: 'r', code: 'behind', message: REFUSAL }],
    }))).toBe(said(sentLine(4), t('pushedBehind', { count: 1 })));
  });

  it('a push the repository has newer changes for says nothing was sent and to pull first', () => {
    expect(report.pushed(pushed({ needsPull: true })))
      .toBe(said(t('pushedNone'), t('pushedNeedsPull')));
  });

  it('a refusal code the page does not know shows the repository’s own message as it came, the first only', () => {
    expect(report.pushed(pushed({
      sent: 1,
      refused: [
        { record: 'a', code: 'invalid_request', message: REFUSAL },
        { record: 'b', code: 'invalid_request', message: 'Another.' },
      ],
    }))).toBe(said(sentLine(1), t('pushedRefused', { count: 2, message: REFUSAL })));
  });

  it('a push that sent everything and was not refused is not an error', () => {
    expect(SyncReport.troubled(pushed({ sent: 1 }))).toBe(false);
  });

  it('a push the repository wants a pull before is an error', () => {
    expect(SyncReport.troubled(pushed({ needsPull: true }))).toBe(true);
  });

  it('a push with a refusal is an error', () => {
    expect(SyncReport.troubled(pushed({ refused: [{ code: 'x', message: 'y' }] }))).toBe(true);
  });

  it('a publication says where, and when it is not finished', () => {
    expect(report.published({ id: 'k3', finished: true }, REPOSITORY))
      .toBe(t('published', { repository: REPOSITORY }));

    expect(report.published({ id: 'k3', finished: false }, REPOSITORY))
      .toBe(said(t('published', { repository: REPOSITORY }), t('publishedUnfinished')));
  });

  it('a pull that kept local edits of the description over the repository’s says so', () => {
    const pulled = { updated: 2, conflicts: 0, statusReset: [] };
    const titleKept = t('pulledHeaderKept', { keys: t('detailsLabelTitle') });
    const partTitle = (id: string): string => (id === 'births' ? PART_TITLE : id);

    expect(report.pulled({ ...pulled, kept: { header: ['title', 'yearFrom'], parts: [] } })).toBe(said(
      pulledLine(2),
      t('pulledHeaderKept', { keys: `${t('detailsLabelTitle')}, ${t('detailsLabelYearFrom')}` }),
    ));

    expect(report.pulled({ ...pulled, kept: { header: [], parts: ['births'] } }, partTitle))
      .toBe(said(pulledLine(2), keptPart(PART_TITLE)));

    expect(report.pulled({ ...pulled, kept: { header: [], parts: ['gone'] } }, () => ''))
      .toBe(said(pulledLine(2), keptPart('gone')));

    expect(report.pulled({
      updated: 0, conflicts: 0, statusReset: [], kept: { header: ['title'], parts: [] },
    })).toBe(titleKept);

    expect(report.pulled({ ...pulled, kept: { header: [], parts: [] } })).toBe(pulledLine(2));
    expect(SyncReport.pulledTroubled({ ...pulled, kept: { header: ['title'], parts: [] } })).toBe(true);
    expect(SyncReport.pulledTroubled(pulled)).toBe(false);
    expect(SyncReport.pulledTroubled({ ...pulled, conflicts: 1 })).toBe(true);
  });

  it('a pull says how many of this copy’s waiting suggestions another copy replaced', () => {
    const pulled = { updated: 2, conflicts: 0, statusReset: [] };

    expect(report.pulled({ ...pulled, superseded: 1 }))
      .toBe(said(pulledLine(2), tc(1, 'pulledSuperseded', { count: 1 })));

    expect(report.pulled({
      updated: 0, conflicts: 0, statusReset: [], superseded: 2,
    })).toBe(tc(2, 'pulledSuperseded', { count: 2 }));

    expect(report.pulled({ ...pulled, superseded: 0 })).toBe(pulledLine(2));
    expect(SyncReport.pulledTroubled({ ...pulled, superseded: 1 })).toBe(true);
  });

  it('a pull says how many of this account’s items were accepted, and its records rejected', () => {
    const pulled = { updated: 2, conflicts: 0, statusReset: [] };

    expect(report.pulled({ ...pulled, accepted: 3, rejected: ['r1'] })).toBe(said(pulledLine(2), tc(3, 'pulledAccepted', { count: 3 }), tc(1, 'pulledRejected', { count: 1 })));

    expect(report.pulled({ ...pulled, accepted: 1, rejected: ['r1', 'r2'] })).toBe(said(pulledLine(2), tc(1, 'pulledAccepted', { count: 1 }), tc(2, 'pulledRejected', { count: 2 })));

    expect(ukrainianReport.pulled({ ...pulled, accepted: 3, rejected: ['r1'] })).toBe(said(
      tu('pulled', { records: countedUkrainian(2, 'record') }),
      tcu(3, 'pulledAccepted', { count: 3 }),
      tcu(1, 'pulledRejected', { count: 1 }),
    ));

    expect(report.pulled({ ...pulled, accepted: 0, rejected: [] })).toBe(pulledLine(2));
    expect(SyncReport.pulledTroubled({ ...pulled, rejected: ['r1'] })).toBe(true);
    expect(SyncReport.pulledTroubled({ ...pulled, accepted: 4 })).toBe(false);
  });

  it('a push says how many of its changes went in at once', () => {
    expect(report.pushed(pushed({ sent: 5, applied: 3 }))).toBe(said(sentLine(5), appliedLine(3)));
    expect(report.pushed(pushed({ sent: 2, applied: 0 }))).toBe(sentLine(2));
  });

  it('a pull says which of this account’s rejected records it put back into the book', () => {
    const pulled = { updated: 0, conflicts: 0, statusReset: [] };

    expect(report.pulled({ ...pulled, restored: ['r1', 'r2'] }))
      .toBe(tc(2, 'pulledRestored', { count: 2 }));

    expect(report.pulled({ ...pulled, restored: [] })).toBe(t('pulledNothing'));
    expect(SyncReport.pulledTroubled({ ...pulled, restored: ['r1'] })).toBe(true);
  });

  it('a push says what the pull after it did: statuses taken back, conflicts, rejections, others’ updates', () => {
    const quiet = { updated: 0, conflicts: 0, statusReset: [] };

    expect(report.pushed(pushed({ sent: 2, applied: 2 }), quiet))
      .toBe(said(sentLine(2), appliedLine(2)));

    expect(SyncReport.troubled(pushed({ sent: 2, applied: 2 }), quiet)).toBe(false);

    const busy = {
      updated: 3, conflicts: 1, statusReset: [PART], rejected: ['r1'],
    };

    expect(report.pushed(pushed({ sent: 2, applied: 1 }), busy)).toBe(said(
      sentLine(2),
      appliedLine(1),
      t('pushedThenPulled', { records: counted(3, 'record') }),
      counted(1, 'conflict'),
      statusReset(PART),
      tc(1, 'pulledRejected', { count: 1 }),
    ));

    expect(SyncReport.troubled(pushed({ sent: 2, applied: 1 }), busy)).toBe(true);
    const reset = { ...quiet, statusReset: [PART] };
    expect(SyncReport.troubled(pushed({ sent: 1, applied: 1 }), reset)).toBe(true);

    const updated = { ...quiet, updated: 2 };

    expect(ukrainianReport.pushed(pushed({ sent: 1, applied: 1 }), updated)).toBe(said(
      tu('pushedSent', { changes: countedUkrainian(1, 'change') }),
      tu('pushedApplied', { count: 1 }),
      tu('pushedThenPulled', { records: countedUkrainian(2, 'record') }),
    ));
  });

  it('a push whose pull after it was lost says to pull to confirm what was sent, not that others changed it', () => {
    expect(report.pushed(pushed({ sent: 2, applied: 2, needsPull: true })))
      .toBe(said(sentLine(2), appliedLine(2), t('pushedConfirm')));

    expect(report.pushed(pushed({ needsPull: true })))
      .toBe(said(t('pushedNone'), t('pushedNeedsPull')));
  });

  it('a push counts the answers this version does not understand', () => {
    expect(report.pushed(pushed({ sent: 1, unknown: 2 })))
      .toBe(said(sentLine(1), tc(2, 'pushedUnknown', { count: 2 })));

    expect(ukrainianReport.pushed(pushed({ unknown: 1 })))
      .toBe(said(tu('pushedNone'), tcu(1, 'pushedUnknown', { count: 1 })));
  });

  it('answers this version does not understand make the push report an error', () => {
    expect(SyncReport.troubled(pushed({ unknown: 1 }))).toBe(true);
  });

  it('a push that pulled first says what that pull brought, as a pull says it, before what it sent', () => {
    const quiet = { updated: 0, conflicts: 0, statusReset: [] };
    const brought = { updated: 2, conflicts: 0, statusReset: [] };

    expect(report.pushed(pushed(), null, () => '', brought))
      .toBe(said(pulledLine(2), t('pushedNothing')));

    expect(SyncReport.troubled(pushed(), null, brought)).toBe(false);
    expect(report.pushed(pushed({ sent: 1 }), null, () => '', quiet)).toBe(sentLine(1));
    const conflict = { updated: 1, conflicts: 1, statusReset: [] };

    expect(report.pushed(pushed(), null, () => '', conflict))
      .toBe(said(pulledLine(1), counted(1, 'conflict'), t('pushedNone')));

    expect(SyncReport.troubled(pushed(), null, conflict)).toBe(true);
    expect(SyncReport.troubled(pushed(), null, { ...quiet, statusReset: [PART] })).toBe(true);

    expect(ukrainianReport.pushed(pushed({ sent: 1 }), null, () => '', brought)).toBe(said(
      tu('pulled', { records: countedUkrainian(2, 'record') }),
      tu('pushedSent', { changes: countedUkrainian(1, 'change') }),
    ));
  });

  it('a push that failed after its first pull says what that pull brought, then the error', () => {
    const brought = { updated: 2, conflicts: 0, statusReset: [] };

    expect(report.afterPulledFirst(WHAT_WENT_WRONG, brought))
      .toBe(said(pulledLine(2), WHAT_WENT_WRONG));

    const quiet = { updated: 0, conflicts: 0, statusReset: [] };
    expect(report.afterPulledFirst(WHAT_WENT_WRONG, quiet)).toBe(WHAT_WENT_WRONG);
    expect(report.afterPulledFirst(WHAT_WENT_WRONG, null)).toBe(WHAT_WENT_WRONG);
    const conflict = { ...brought, conflicts: 1 };

    expect(report.afterPulledFirst(WHAT_WENT_WRONG, conflict))
      .toBe(said(pulledLine(2), counted(1, 'conflict'), WHAT_WENT_WRONG));
  });

  describe('a pull is shown as an error when it left something to look at', () => {
    const quiet = { updated: 1, conflicts: 0, statusReset: [] };

    it.each([
      ['a conflict', { conflicts: 1 }],
      ['a local edit kept over the repository’s', { kept: { header: ['title'], parts: [] } }],
      ['a part edit kept over the repository’s', { kept: { header: [], parts: ['births'] } }],
      ['a waiting suggestion replaced from another copy', { superseded: 1 }],
      ['a record of this account rejected', { rejected: ['r1'] }],
      ['a rejected record put back to rework', { restored: ['r1'] }],
    ])('%s', (_, more) => {
      expect(SyncReport.pulledTroubled({ ...quiet, ...more })).toBe(true);
    });

    it('nothing to look at, even with items accepted, is not an error', () => {
      expect(SyncReport.pulledTroubled({ ...quiet, accepted: 4 })).toBe(false);
    });
  });
});
