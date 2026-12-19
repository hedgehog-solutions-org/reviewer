import { describe, expect, it } from 'vitest';

import {
  ChangeKind, ChangeState, HeldCode, Review,
} from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import RepositoryBarModel, { NoticeKind } from '@pages/review/models/repository-bar-model';
import { LOCAL, linked } from '../../../support/sync-views';
import { t, tc } from '../../../support/words';

const i18n = new Translator();
const ukrainian = new Translator(Language.Ukrainian);
const REMOVAL_NOTE = 'A duplicate of another book.';

const change = (state: ChangeState, more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Edit, record: `r-${state}`, part: 'births', title: 'Іван', state, key: `record:r-${state}`, ...more,
});

const model = (view: SyncView, repositories = 1): RepositoryBarModel => (
  new RepositoryBarModel(view, repositories, i18n));

const said = (bar: RepositoryBarModel): string[] => bar.notices.map((notice) => notice.text);
const kinds = (bar: RepositoryBarModel): NoticeKind[] => bar.notices.map((notice) => notice.kind);

const CONFLICT = {
  record: 'r', part: null, title: 'r', mine: null, theirs: null,
};

describe('RepositoryBarModel', () => {
  it('a local book shows only Publish', () => {
    const bar = model(LOCAL);
    expect(bar.visible).toBe(true);
    expect(bar.local).toBe(true);
    expect(bar.showPublish).toBe(true);
    expect(bar.incoming).toBe(null);
    expect(bar.outgoing).toBe(null);
    expect(bar.pullEnabled).toBe(false);
    expect(bar.pushEnabled).toBe(false);
    expect(said(bar)).toEqual([]);
  });

  it('a book of a repository shows Pull and Push instead of Publish, and no status chip', () => {
    const bar = model(linked());
    expect(bar.local).toBe(false);
    expect(bar.showPublish).toBe(false);
    expect(bar.pullEnabled).toBe(true);
    expect('status' in bar).toBe(false);
    expect('statusLabel' in bar).toBe(false);
  });

  it("the repository's name is shown only when the list has more than one", () => {
    expect(model(linked(), 1).repositoryName).toBe(null);
    expect(model(linked(), 2).repositoryName).toBe('Example Repository');
    expect(model(LOCAL, 2).repositoryName).toBe(null);
  });

  it('the bar says nothing of progress, waiting, other places or changes: only the repository and its actions', () => {
    const bar = model(linked({ progress: { records: 340, accepted: 212 } }));

    ['progressText', 'progressRatio', 'progressComplete', 'progressSelects', 'progressTitle',
      'waiting', 'waitingLabel', 'elsewhere', 'elsewhereLabel', 'changesLabel', 'conflicted',
    ].forEach((member) => expect(member in bar).toBe(false));
  });

  it('the log button is offered for a book of a repository, not a local or a removed one', () => {
    expect(model(linked()).showLog).toBe(true);
    expect(model(LOCAL).showLog).toBe(false);
    expect(model(linked({ bookRemoved: { note: null } })).showLog).toBe(false);
  });

  it('the discussion button is offered where the log button is', () => {
    expect(model(linked()).showDiscussion).toBe(true);
    expect(model(LOCAL).showDiscussion).toBe(false);
    expect(model(linked({ bookRemoved: { note: null } })).showDiscussion).toBe(false);
  });

  it('incoming is hidden when not asked or nothing is new', () => {
    expect(model(linked({ incoming: null })).incoming).toBe(null);
    expect(model(linked({ incoming: 0 })).incoming).toBe(null);
    expect(model(linked({ incoming: 2 })).incoming).toBe(2);
  });

  it('outgoing counts what a push would send: local, rejected or outdated, and not held', () => {
    const bar = model(linked({
      canPush: true,
      changes: [
        change(ChangeState.Local),
        change(ChangeState.Rejected),
        change(ChangeState.Outdated),
        change(ChangeState.Waiting),
        change(ChangeState.Local, { kind: ChangeKind.Moved, heldCode: HeldCode.CannotMove }),
      ],
    }));

    expect(bar.outgoing).toBe(3);
    expect(model(linked()).outgoing).toBe(null);
  });

  it('Push is enabled when the view says a push has something to do', () => {
    const bar = model(linked({ canPush: true, changes: [change(ChangeState.Local)] }));
    expect(bar.pushEnabled).toBe(true);
    expect(bar.pushTitle).toBe(t('pushTitle'));
  });

  it("Push's title says what it opens to, or why there is nothing to send now", () => {
    const conflicts = model(linked({
      conflicts: [{
        record: 'r', part: null, title: 'r', mine: null, theirs: null,
      }],
      changes: [change(ChangeState.Local, { heldCode: HeldCode.Conflict })],
    }));

    expect(conflicts.pushTitle).toBe(t('pushConflicts'));
    const owed = model(linked({ needsPull: true, changes: [change(ChangeState.Local)] }));
    expect(owed.pushTitle).toBe(t('pushNeedsPull'));

    const held = model(linked({
      changes: [change(ChangeState.Local, { heldCode: HeldCode.CannotMove })],
    }));

    expect(held.pushTitle).toBe(t('pushHeld'));
    const waiting = model(linked({ changes: [change(ChangeState.Waiting)] }));
    expect(waiting.pushTitle).toBe(t('pushNothing'));
    const rejected = model(linked({ rejected: [{ record: 'r', title: 'r', note: null }] }));
    expect(rejected.pushTitle).toBe(t('pushSee'));
    expect(model(linked()).pushTitle).toBe(t('pushNothing'));
  });

  it('Push opens the commit dialog whenever it has anything to show, conflicts and all', () => {
    const conflict = {
      record: 'r', part: null, title: 'r', mine: null, theirs: null,
    };

    const enabled = (more: Partial<SyncView>): boolean => model(linked(more)).pushEnabled;
    expect(enabled({})).toBe(false);
    expect(enabled({ changes: [change(ChangeState.Waiting)] })).toBe(false);
    const behind = change(ChangeState.Local, { heldCode: HeldCode.Behind });
    expect(enabled({ changes: [behind] })).toBe(true);
    expect(enabled({ conflicts: [conflict] })).toBe(true);
    expect(enabled({ rejected: [{ record: 'r5', title: 'r5', note: 'Ні.' }] })).toBe(true);
    expect(enabled({ withdrawals: 2 })).toBe(true);
    expect(enabled({ needsPull: true, changes: [change(ChangeState.Local)] })).toBe(true);
    expect(model(linked({ conflicts: [conflict] })).pushReady).toBe(false);
    expect(model(linked({ withdrawals: 1, canPush: true })).pushReady).toBe(true);
  });

  it('a conflict marks Push: its warning tone, and a title that says there are conflicts to settle', () => {
    const conflicted = model(linked({
      conflicts: [{
        record: 'r', part: null, title: 'r', mine: null, theirs: null,
      }],
    }));

    expect(conflicted.pushConflicted).toBe(true);
    expect(conflicted.pushTitle).toBe(t('pushConflicts'));
    expect(model(linked({ changes: [change(ChangeState.Local)] })).pushConflicted).toBe(false);

    const uk = new RepositoryBarModel(linked({
      conflicts: [{
        record: 'r', part: null, title: 'r', mine: null, theirs: null,
      }],
    }), 1, ukrainian);

    expect(uk.pushTitle).toBe(ukrainian.t('pushConflicts'));
  });

  it('a notice is a few words for the bar, with the whole of it and what it is of kept beside them', () => {
    const [notice] = model(linked({ bookRemoved: { note: REMOVAL_NOTE } })).notices;
    expect(notice?.kind).toBe(NoticeKind.Removed);
    expect(notice?.label).toBe(t('noticeRemovedLabel'));
    expect(notice?.label).not.toContain(REMOVAL_NOTE);
    expect(notice?.text).toBe(t('noticeRemoved'));

    expect(kinds(model(linked({
      throttled: { minutes: 3 }, problems: ['one'], rebasing: true, needsPull: true, publishing: true,
    })))).toEqual([
      NoticeKind.Throttled, NoticeKind.Problems, NoticeKind.OutOfDate, NoticeKind.NeedsPull,
      NoticeKind.Publishing,
    ]);
  });

  it('the validator’s problems are said one to a line under their notice, and counted in its label', () => {
    const [notice] = model(linked({ problems: ['one', 'two'] })).notices;
    expect(notice?.lines).toEqual(['one', 'two']);
    expect(notice?.label).toBe(`2 ${tc(2, 'problem')}`);
  });

  it('conflicts are counted for the bar while a push is possible at all', () => {
    expect(model(linked({ conflicts: [CONFLICT, CONFLICT] })).conflicts).toBe(2);
    expect(model(linked()).conflicts).toBe(0);
    expect(model(linked({ conflicts: [CONFLICT], bookRemoved: { note: null } })).conflicts).toBe(0);
  });

  it('a pull is offered with a notice that a pull settles, and with no other', () => {
    const owed = [
      { rebasing: true }, { needsPull: true }, { needsPull: true, pullCutShort: true },
      { publishing: true },
    ];

    owed.forEach((view) => expect(model(linked(view)).offerPull).toBe(true));

    expect(model(linked({ problems: ['one'] })).offerPull).toBe(false);
    expect(model(linked({ bookRemoved: { note: null } })).offerPull).toBe(false);
    expect(model(linked()).offerPull).toBe(false);
  });

  it('notices: a shadowed file, problems, a pull owed, an unfinished publication', () => {
    expect(said(model(LOCAL))).toEqual([]);
    const shadowed = model({ ...LOCAL, shadowed: 'k3f9x2m7qa.json' });
    expect(shadowed.showPublish).toBe(false);
    expect(said(shadowed)).toEqual([t('noticeShadowed', { file: 'k3f9x2m7qa.json' })]);
    const problems = model(linked({ problems: ['one', 'two'] }));
    expect(said(problems)[0]).toBe(t('noticeProblems', { problems: `2 ${tc(2, 'problem')}` }));
    expect(said(model(linked({ needsPull: true })))[0]).toBe(t('noticeNeedsPull'));
    expect(said(model(linked({ publishing: true })))[0]).toBe(t('noticePublishing'));
  });

  it('a link this app cannot read offers nothing but its notice', () => {
    const bar = model({ ...LOCAL, unreadableLink: true });
    expect(bar.visible).toBe(true);
    expect(bar.showPublish).toBe(false);
    expect(bar.pullEnabled).toBe(false);
    expect(bar.pushEnabled).toBe(false);

    expect(said(bar)).toEqual([t('noticeUnreadableLink')]);
  });

  it('an edit not saved yet makes Push possible: the push saves it first', () => {
    const editing = new RepositoryBarModel(linked(), 1, i18n, true);
    expect(editing.pushEnabled).toBe(true);
    expect(editing.pushTitle).toBe(t('pushTitle'));
    expect(new RepositoryBarModel(LOCAL, 1, i18n, true).pushEnabled).toBe(false);

    const conflicts = linked({
      conflicts: [{
        record: 'r', part: null, title: 'r', mine: null, theirs: null,
      }],
    });

    expect(new RepositoryBarModel(conflicts, 1, i18n, true).pushReady).toBe(false);
    const owed = linked({ needsPull: true });
    expect(new RepositoryBarModel(owed, 1, i18n, true).pushReady).toBe(false);
  });

  it('a change in a state this version does not know is not counted to send', () => {
    expect(model(linked({ changes: [change('parked' as ChangeState)] })).outgoing).toBe(null);
  });

  it('a change of a kind this version does not know, in a sendable state, still is counted', () => {
    expect(model(linked({ changes: [{ ...change(ChangeState.Local), kind: 'split' }] })).outgoing).toBe(1);
  });

  it('the book’s description changed counts in ↑ n, unless it is held', () => {
    const description: Change = {
      kind: ChangeKind.Description, key: 'description', before: {}, after: { title: 'x' }, state: ChangeState.Local,
    };

    expect(model(linked({ changes: [description] })).outgoing).toBe(1);
    const held: Change = { ...description, heldCode: HeldCode.Behind };
    expect(model(linked({ changes: [held] })).outgoing).toBe(null);
  });

  it('Pull stands out when there is something to pull, Push when there is something to push', () => {
    const quiet = model(linked({ incoming: 0 }));
    expect(quiet.pullReady).toBe(false);
    expect(quiet.pushReady).toBe(false);
    expect(model(linked({ incoming: 3 })).pullReady).toBe(true);
    expect(model(linked({ needsPull: true })).pullReady).toBe(true);
    const sendable = linked({ canPush: true, changes: [change(ChangeState.Local)] });
    expect(model(sendable).pushReady).toBe(true);
    const waiting = model(linked({ changes: [change(ChangeState.Waiting)] }));
    expect(waiting.pushReady).toBe(false);
    const editing = new RepositoryBarModel(linked(), 1, i18n, true);
    expect(editing.pushReady).toBe(true);
    expect(model(LOCAL).pullReady).toBe(false);
    expect(model(LOCAL).pushReady).toBe(false);
  });

  it('signed out, Push stays offered: pressing it signs in first, then opens the dialog', () => {
    const view = (more: Partial<SyncView> = {}): SyncView => linked({
      signedIn: false, account: null, canPush: false, changes: [change(ChangeState.Local)], ...more,
    });

    const bar = model(view());
    expect(bar.pushEnabled).toBe(true);
    expect(bar.pushReady).toBe(true);
    expect(bar.pushTitle).toBe(t('pushSignInTitle'));
    expect(model(view({ changes: [change(ChangeState.Waiting)] })).pushEnabled).toBe(false);
    expect(model(view({ changes: [change(ChangeState.Waiting)] })).pushReady).toBe(false);

    expect(model(view({
      conflicts: [{
        record: 'r', part: null, title: 'r', mine: null, theirs: null,
      }],
    })).pushReady).toBe(false);

    expect(model(view({ needsPull: true })).pushReady).toBe(false);

    expect(model(view({
      changes: [change(ChangeState.Local, { heldCode: HeldCode.OtherAccount })],
    })).pushReady).toBe(false);

    expect(model(view({ changes: [] })).pushEnabled).toBe(false);
  });

  it('a book the repository removed says so with its note, and offers only Keep as a local book', () => {
    const bar = model(linked({
      bookRemoved: { note: REMOVAL_NOTE },
      incoming: 3,
      changes: [change(ChangeState.Local)],
      canPush: false,
    }));

    expect(bar.removed).toBe(true);
    expect(bar.removedNote).toBe(REMOVAL_NOTE);
    expect(said(bar)).toEqual([t('noticeRemoved')]);
    expect(bar.notices[0]?.note).toBe(REMOVAL_NOTE);
    expect(bar.pullEnabled).toBe(false);
    expect(bar.pushEnabled).toBe(false);
    expect(bar.showPull).toBe(false);
    expect(bar.showPush).toBe(false);
    expect(bar.incoming).toBe(null);
    expect(bar.outgoing).toBe(null);
    expect(bar.offerKeepLocal).toBe(true);
    const silent = model(linked({ bookRemoved: { note: null } }));
    expect(said(silent)).toEqual([t('noticeRemoved')]);
    expect(silent.notices[0]?.note).toBeNull();
    expect(model(linked()).offerKeepLocal).toBe(false);
    expect(model(linked()).removed).toBe(false);
  });

  it('a link of an earlier version brought up to date: signed out, one notice and Sign in, no Push', () => {
    const out = model(linked({
      signedIn: false,
      account: null,
      rebasing: true,
      rebaseNeedsSignIn: true,
      progress: { records: 4, accepted: 0 },
      changes: [change(ChangeState.Local)],
      problems: ['one'],
    }));

    expect(said(out)).toEqual([t('noticeRebaseSignIn')]);
    expect(out.offerSignIn).toBe(true);
    expect(out.pushEnabled).toBe(false);
    expect(out.showPush).toBe(false);
    expect(out.showPull).toBe(false);
    const signed = model(linked({ rebasing: true, progress: { records: 4, accepted: 0 } }));
    expect(signed.offerSignIn).toBe(false);
    expect(said(signed)).toEqual([t('noticeRebase')]);
    expect(signed.pullReady).toBe(true);
    expect(signed.showPull).toBe(true);
    expect(model(linked()).offerSignIn).toBe(false);
  });

  it('a push the repository answered “too many requests” says when to try again', () => {
    const bar = model(linked({
      problems: ['parts[0]: no title'],
      throttled: { minutes: 3 },
      changes: [change(ChangeState.Local)],
      canPush: true,
    }));

    expect(said(bar)).toEqual([
      t('noticeTryAgain', { minutes: `3 ${tc(3, 'minute')}` }),
      t('noticeProblems', { problems: `1 ${tc(1, 'problem')}` }),
    ]);

    expect(bar.outgoing).toBe(1);
    const one = new RepositoryBarModel(linked({ throttled: { minutes: 1 } }), 1, ukrainian);
    expect(said(one)).toEqual([ukrainian.t('noticeTryAgain', { minutes: ukrainian.tn(1, 'minute') })]);
    const five = new RepositoryBarModel(linked({ throttled: { minutes: 5 } }), 1, ukrainian);
    expect(said(five)).toEqual([ukrainian.t('noticeTryAgain', { minutes: ukrainian.tn(5, 'minute') })]);
  });

  it('a repository closed for a while says so, like “too many requests”; nothing local is touched', () => {
    const view = linked({ changes: [change(ChangeState.Local)], canPush: true });
    const bar = new RepositoryBarModel(view, 1, i18n, false, true);
    expect(said(bar)).toEqual([t('noticeClosed')]);
    expect(bar.outgoing).toBe(1);
    const uk = new RepositoryBarModel(view, 1, ukrainian, false, true);
    expect(said(uk)).toEqual([ukrainian.t('noticeClosed')]);
  });

  it('closed for a while with a wait says how long; a long wait is said in hours', () => {
    const view = linked({ changes: [change(ChangeState.Local)], canPush: true });

    const closedFor = (minutes: number, words = i18n) => (
      said(new RepositoryBarModel(view, 1, words, false, true, minutes)));

    expect(closedFor(10)).toEqual([t('noticeClosedFor', { wait: `10 ${tc(10, 'minute')}` })]);
    expect(closedFor(125)).toEqual([t('noticeClosedFor', { wait: `3 ${tc(3, 'hour')}` })]);
    expect(closedFor(10, ukrainian)).toEqual([ukrainian.t('noticeClosedFor', { wait: ukrainian.tn(10, 'minute') })]);

    expect(said(model(linked({ throttled: { minutes: 1440 } }))))
      .toEqual([t('noticeTryAgain', { minutes: `24 ${tc(24, 'hour')}` })]);

    expect(said(new RepositoryBarModel(linked({ throttled: { minutes: 90 } }), 1, ukrainian)))
      .toEqual([ukrainian.t('noticeTryAgain', { minutes: ukrainian.tn(2, 'hour') })]);
  });

  it('what was pushed and not confirmed yet: pull to confirm it', () => {
    expect(said(model(linked({ needsPull: true })))).toEqual([t('noticeNeedsPull')]);
  });

  it('a held change without a code is not counted to send', () => {
    const bar = model(linked({ changes: [change(ChangeState.Local, { held: 'a newer reason' })] }));
    expect(bar.outgoing).toBe(null);
  });

  it('the next record not reviewed after the selected one, in the document’s order, wrapping', () => {
    const view = linked({
      review: {
        records: {
          r2: { state: Review.Waiting, author: 'Olena', own: true },
          r4: { state: Review.Waiting, author: 'Bohdan', own: false },
          r5: { state: Review.Rejected, author: 'Olena', own: true },
          r6: null,
        },
        parts: {},
        description: null,
      },
    });

    const order = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];
    const bar = model(view);
    expect(bar.nextNotReviewed(order, null)).toBe('r2');
    expect(bar.nextNotReviewed(order, 'r2')).toBe('r4');
    expect(bar.nextNotReviewed(order, 'r3')).toBe('r4');
    expect(bar.nextNotReviewed(order, 'r4')).toBe('r2');
    expect(bar.nextNotReviewed(order, 'gone')).toBe('r2');
    expect(bar.nextNotReviewed(['r2'], 'r2')).toBe('r2');
    expect(model(linked()).nextNotReviewed(order, null)).toBe(null);
    expect(model(LOCAL).nextNotReviewed(order, null)).toBe(null);
  });

  it('a pull cut short says a pull is owed, and Push stays possible: it pulls first', () => {
    const bar = model(linked({
      needsPull: true, pullCutShort: true, changes: [change(ChangeState.Local)], canPush: true,
    }));

    expect(said(bar)).toEqual([t('noticePullCutShort')]);
    expect(bar.pushEnabled).toBe(true);
    expect(bar.pullReady).toBe(true);
    const cut = linked({ needsPull: true, pullCutShort: true });
    const uk = new RepositoryBarModel(cut, 1, ukrainian);
    expect(said(uk)).toEqual([ukrainian.t('noticePullCutShort')]);
  });

  it('offline, a book of a repository says so in place of the log, Pull and Push; a local book is as ever', () => {
    const offline = (view: SyncView): RepositoryBarModel => (
      new RepositoryBarModel(view, 1, i18n, false, false, null, true));

    const bar = offline(linked({ canPush: true, changes: [change(ChangeState.Local)] }));
    expect(bar.offline).toBe(true);

    expect([bar.showLog, bar.showDiscussion, bar.showPull, bar.showPush])
      .toEqual([false, false, false, false]);

    expect(bar.pushEnabled).toBe(false);
    expect(bar.outgoing).toBe(1);
    expect(model(linked()).offline).toBe(false);
    const local = offline(LOCAL);
    expect(local.offline).toBe(false);
    expect(local.showPublish).toBe(true);
  });
});
