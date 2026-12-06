import { describe, expect, it } from 'vitest';

import type { Pushed } from '@typings/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import SyncReport from '@models/sync/sync-report';

const report = new SyncReport(new Translator());

const pushed = (more: Partial<Pushed> = {}): Pushed => ({
  sent: 0, applied: 0, refused: [], withdrawn: 0, needsPull: false, ...more,
});

describe('sync-report', () => {
  it('a pull says how many records it updated, its conflicts and the statuses put back', () => {
    expect(report.pulled({ updated: 3, conflicts: 0, statusReset: [] })).toBe('Pulled: 3 records updated');
    expect(report.pulled({ updated: 1, conflicts: 0, statusReset: [] })).toBe('Pulled: 1 record updated');
    expect(report.pulled({ updated: 3, conflicts: 1, statusReset: ['Births'] })).toBe('Pulled: 3 records updated · 1 conflict · part “Births” has its status from the repository again: check its new records');
    expect(report.pulled({ updated: 0, conflicts: 2, statusReset: [] })).toBe('Pulled: 0 records updated · 2 conflicts');
    expect(report.pulled({ updated: 0, conflicts: 0, statusReset: [] })).toBe('Nothing new');
  });

  it('a push says how many changes it sent, or that there was nothing to send', () => {
    expect(report.pushed(pushed({ sent: 5 }))).toBe('Pushed: 5 changes sent');
    expect(report.pushed(pushed())).toBe('Nothing to send');
  });

  it('a push says how many suggestions it withdrew', () => {
    expect(report.pushed(pushed({ withdrawn: 2 }))).toBe('2 suggestions withdrawn');
  });

  it('a refusal code the page knows is said in the page’s words: behind says pull first', () => {
    expect(report.pushed(pushed({
      sent: 4,
      needsPull: true,
      refused: [{ record: 'r', code: 'behind', message: 'The record has changed since this version: pull first.' }],
    }))).toBe('Pushed: 4 changes sent · 1 refused: pull first');
  });

  it('a push the repository has newer changes for says nothing was sent and to pull first', () => {
    expect(report.pushed(pushed({ needsPull: true }))).toBe('Nothing was sent · the repository has newer changes: pull first');
  });

  it('a refusal code the page does not know shows the repository’s own message as it came, the first only', () => {
    expect(report.pushed(pushed({
      sent: 1,
      refused: [
        { record: 'a', code: 'invalid_request', message: 'The record is not valid.' },
        { record: 'b', code: 'invalid_request', message: 'Another.' },
      ],
    }))).toBe('Pushed: 1 change sent · 2 refused: The record is not valid.');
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
    expect(report.published({ id: 'k3', finished: true }, 'Example')).toBe('Published to Example');
    expect(report.published({ id: 'k3', finished: false }, 'Example')).toBe('Published to Example · pull to finish it once the repository can be reached');
  });

  it('a pull that kept local edits of the description over the repository’s says so', () => {
    const pulled = { updated: 2, conflicts: 0, statusReset: [] };
    expect(report.pulled({ ...pulled, kept: { header: ['title', 'yearFrom'], parts: [] } })).toBe('Pulled: 2 records updated · your edit of the book’s description (Title, From (year)) is kept over the repository’s new one: check it');
    expect(report.pulled({ ...pulled, kept: { header: [], parts: ['births'] } }, (id) => (id === 'births' ? 'Народження' : id))).toBe('Pulled: 2 records updated · your edit of part “Народження” is kept over the repository’s new one: check it');
    expect(report.pulled({ ...pulled, kept: { header: [], parts: ['gone'] } }, () => '')).toBe('Pulled: 2 records updated · your edit of part “gone” is kept over the repository’s new one: check it');

    expect(report.pulled({
      updated: 0, conflicts: 0, statusReset: [], kept: { header: ['title'], parts: [] },
    })).toBe('your edit of the book’s description (Title) is kept over the repository’s new one: check it');

    expect(report.pulled({ ...pulled, kept: { header: [], parts: [] } })).toBe('Pulled: 2 records updated');
    expect(SyncReport.pulledTroubled({ ...pulled, kept: { header: ['title'], parts: [] } })).toBe(true);
    expect(SyncReport.pulledTroubled(pulled)).toBe(false);
    expect(SyncReport.pulledTroubled({ ...pulled, conflicts: 1 })).toBe(true);
  });

  it('a pull says how many of this copy’s waiting suggestions another copy replaced', () => {
    const pulled = { updated: 2, conflicts: 0, statusReset: [] };
    expect(report.pulled({ ...pulled, superseded: 1 })).toBe('Pulled: 2 records updated · 1 of your waiting suggestions was replaced from another copy');

    expect(report.pulled({
      updated: 0, conflicts: 0, statusReset: [], superseded: 2,
    })).toBe('2 of your waiting suggestions were replaced from another copy');

    expect(report.pulled({ ...pulled, superseded: 0 })).toBe('Pulled: 2 records updated');
    expect(SyncReport.pulledTroubled({ ...pulled, superseded: 1 })).toBe(true);
  });

  it('a pull says how many of this account’s items were accepted, and its records rejected', () => {
    const pulled = { updated: 2, conflicts: 0, statusReset: [] };
    expect(report.pulled({ ...pulled, accepted: 3, rejected: ['r1'] })).toBe('Pulled: 2 records updated · 3 of your items were accepted · 1 of your records was rejected: see Push');
    expect(report.pulled({ ...pulled, accepted: 1, rejected: ['r1', 'r2'] })).toBe('Pulled: 2 records updated · 1 of your items was accepted · 2 of your records were rejected: see Push');
    const uk = new SyncReport(new Translator(Language.Ukrainian));
    expect(uk.pulled({ ...pulled, accepted: 3, rejected: ['r1'] })).toBe('Отримано: оновлено 2 записи · прийнято ваших: 3 · відхилено ваших записів: 1 — див. «Надіслати»');
    expect(report.pulled({ ...pulled, accepted: 0, rejected: [] })).toBe('Pulled: 2 records updated');
    expect(SyncReport.pulledTroubled({ ...pulled, rejected: ['r1'] })).toBe(true);
    expect(SyncReport.pulledTroubled({ ...pulled, accepted: 4 })).toBe(false);
  });

  it('a push says how many of its changes went in at once', () => {
    expect(report.pushed(pushed({ sent: 5, applied: 3 }))).toBe('Pushed: 5 changes sent · 3 went in at once');
    expect(report.pushed(pushed({ sent: 2, applied: 0 }))).toBe('Pushed: 2 changes sent');
  });

  it('a pull says which of this account’s rejected records it put back into the book', () => {
    const pulled = { updated: 0, conflicts: 0, statusReset: [] };
    expect(report.pulled({ ...pulled, restored: ['r1', 'r2'] })).toBe('2 of your rejected records were put back in the book, to rework: see Push');
    expect(report.pulled({ ...pulled, restored: [] })).toBe('Nothing new');
    expect(SyncReport.pulledTroubled({ ...pulled, restored: ['r1'] })).toBe(true);
  });

  it('a push says what the pull after it did: statuses taken back, conflicts, rejections, others’ updates', () => {
    const quiet = { updated: 0, conflicts: 0, statusReset: [] };
    expect(report.pushed(pushed({ sent: 2, applied: 2 }), quiet)).toBe('Pushed: 2 changes sent · 2 went in at once');
    expect(SyncReport.troubled(pushed({ sent: 2, applied: 2 }), quiet)).toBe(false);

    const busy = {
      updated: 3, conflicts: 1, statusReset: ['Births'], rejected: ['r1'],
    };

    expect(report.pushed(pushed({ sent: 2, applied: 1 }), busy)).toBe('Pushed: 2 changes sent · 1 went in at once · then pulled: 3 records updated · 1 conflict'
        + ' · part “Births” has its status from the repository again: check its new records'
        + ' · 1 of your records was rejected: see Push');

    expect(SyncReport.troubled(pushed({ sent: 2, applied: 1 }), busy)).toBe(true);
    expect(SyncReport.troubled(pushed({ sent: 1, applied: 1 }), { ...quiet, statusReset: ['Births'] })).toBe(true);
    const uk = new SyncReport(new Translator(Language.Ukrainian));
    expect(uk.pushed(pushed({ sent: 1, applied: 1 }), { ...quiet, updated: 2 })).toBe('Надіслано: 1 зміна · одразу внесено: 1 · потім отримано: оновлено 2 записи');
  });

  it('a push whose pull after it was lost says to pull to confirm what was sent, not that others changed it', () => {
    expect(report.pushed(pushed({ sent: 2, applied: 2, needsPull: true }))).toBe('Pushed: 2 changes sent · 2 went in at once · pull to confirm what was sent');
    expect(report.pushed(pushed({ needsPull: true }))).toBe('Nothing was sent · the repository has newer changes: pull first');
  });

  it('a push counts the answers this version does not understand', () => {
    expect(report.pushed(pushed({ sent: 1, unknown: 2 }))).toBe('Pushed: 1 change sent · 2 changes got an answer this version does not understand: pull, then push again');
    const uk = new SyncReport(new Translator(Language.Ukrainian));
    expect(uk.pushed(pushed({ unknown: 1 }))).toBe('Нічого не надіслано · на 1 зміну прийшла відповідь, якої ця версія не розуміє: отримайте, тоді надішліть знову');
  });

  it('answers this version does not understand make the push report an error', () => {
    expect(SyncReport.troubled(pushed({ unknown: 1 }))).toBe(true);
  });

  it('a push that pulled first says what that pull brought, as a pull says it, before what it sent', () => {
    const quiet = { updated: 0, conflicts: 0, statusReset: [] };
    const brought = { updated: 2, conflicts: 0, statusReset: [] };
    expect(report.pushed(pushed(), null, () => '', brought)).toBe('Pulled: 2 records updated · Nothing to send');
    expect(SyncReport.troubled(pushed(), null, brought)).toBe(false);
    expect(report.pushed(pushed({ sent: 1 }), null, () => '', quiet)).toBe('Pushed: 1 change sent');
    const conflict = { updated: 1, conflicts: 1, statusReset: [] };
    expect(report.pushed(pushed(), null, () => '', conflict)).toBe('Pulled: 1 record updated · 1 conflict · Nothing was sent');
    expect(SyncReport.troubled(pushed(), null, conflict)).toBe(true);
    expect(SyncReport.troubled(pushed(), null, { ...quiet, statusReset: ['Births'] })).toBe(true);
    const uk = new SyncReport(new Translator(Language.Ukrainian));
    expect(uk.pushed(pushed({ sent: 1 }), null, () => '', brought)).toBe('Отримано: оновлено 2 записи · Надіслано: 1 зміна');
  });

  it('a push that failed after its first pull says what that pull brought, then the error', () => {
    const brought = { updated: 2, conflicts: 0, statusReset: [] };
    const error = 'Not pushed: the repository cannot be reached';
    expect(report.afterPulledFirst(error, brought)).toBe(`Pulled: 2 records updated · ${error}`);
    const quiet = { updated: 0, conflicts: 0, statusReset: [] };
    expect(report.afterPulledFirst(error, quiet)).toBe(error);
    expect(report.afterPulledFirst(error, null)).toBe(error);
    const conflict = { ...brought, conflicts: 1 };
    expect(report.afterPulledFirst(error, conflict)).toBe(`Pulled: 2 records updated · 1 conflict · ${error}`);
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
