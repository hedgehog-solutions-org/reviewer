import { ChangeState, Review } from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import Enums from '@domain/enums';
import type { Translator } from '@i18n/translator';
import WaitWords from '@models/sync/wait-words';

export enum NoticeKind {
  UnreadableLink = 'unreadable-link',
  Removed = 'removed',
  SignIn = 'sign-in',
  Throttled = 'throttled',
  Unavailable = 'unavailable',
  Shadowed = 'shadowed',
  Problems = 'problems',
  OutOfDate = 'out-of-date',
  PullCutShort = 'pull-cut-short',
  NeedsPull = 'needs-pull',
  Publishing = 'publishing',
}

// WHY: the bar has room for a few words; the whole of it is said where there is room to read it.
export interface BarNotice {
  readonly kind: NoticeKind;
  readonly label: string;
  readonly text: string;
  readonly note: string | null;
  readonly lines: readonly string[];
}

class RepositoryBarModel {
  private static readonly SENDABLE: readonly ChangeState[] = [
    ChangeState.Local, ChangeState.Rejected, ChangeState.Outdated,
  ];

  constructor(
    private readonly view: SyncView,
    private readonly repositories: number,
    private readonly i18n: Translator,
    private readonly editing = false,
    private readonly closed = false,
    private readonly closedMinutes: number | null = null,
    private readonly disconnected = false,
  ) {}

  get visible(): boolean {
    return !this.local || this.showPublish || this.notices.length > 0;
  }

  get local(): boolean {
    return this.view.repository === null;
  }

  get repositoryName(): string | null {
    return this.repositories > 1 ? this.view.repository?.name ?? null : null;
  }

  get removed(): boolean {
    return !this.local && this.view.bookRemoved !== null;
  }

  get removedNote(): string | null {
    return this.removed ? this.view.bookRemoved?.note || null : null;
  }

  get offerKeepLocal(): boolean {
    return this.removed;
  }

  get offerSignIn(): boolean {
    return !this.local && !this.removed && this.view.rebaseNeedsSignIn;
  }

  nextNotReviewed(order: readonly string[], after: string | null): string | null {
    const waiting = this.waitingRecords();

    if (waiting.size === 0) {
      return null;
    }

    const start = after === null ? -1 : order.indexOf(after);
    const turned = [...order.slice(start + 1), ...order.slice(0, start + 1)];

    return turned.find((id) => waiting.has(id)) ?? null;
  }

  private waitingRecords(): ReadonlySet<string> {
    if (this.local || this.removed) {
      return new Set();
    }

    const { records } = this.view.review;

    const waiting = Object.keys(records).filter((id) => (
      Enums.parse(Review, records[id]?.state) === Review.Waiting));

    return new Set(waiting);
  }

  get incoming(): number | null {
    return RepositoryBarModel.shown(this.local || this.removed ? 0 : this.view.incoming ?? 0);
  }

  get outgoing(): number | null {
    if (this.removed) {
      return null;
    }

    return RepositoryBarModel.shown(this.view.changes.filter(RepositoryBarModel.sendable).length);
  }

  get showPublish(): boolean {
    return this.local && this.view.shadowed === null && !this.view.unreadableLink;
  }

  get offline(): boolean {
    return this.disconnected && !this.local && !this.removed;
  }

  get showLog(): boolean {
    return !this.local && !this.removed && !this.disconnected;
  }

  get showDiscussion(): boolean {
    return this.showLog;
  }

  get showPull(): boolean {
    return !this.local && !this.removed && !this.offerSignIn && !this.disconnected;
  }

  get showPush(): boolean {
    return this.showPull;
  }

  get pullEnabled(): boolean {
    return this.showPull;
  }

  get pushEnabled(): boolean {
    const { view } = this;

    if (!this.showPush) {
      return false;
    }

    const listed = view.changes.some((change) => (
      Enums.parse(ChangeState, change.state) !== ChangeState.Waiting));

    return view.canPush || this.editing || listed || view.conflicts.length > 0
      || view.rejected.length > 0 || (view.withdrawals ?? 0) > 0;
  }

  get pullReady(): boolean {
    return this.showPull && (this.incoming !== null || this.view.needsPull || this.view.rebasing);
  }

  get pushReady(): boolean {
    const { view } = this;

    if (!this.showPush) {
      return false;
    }

    const free = view.conflicts.length === 0 && (!view.needsPull || view.pullCutShort);
    const unsaved = this.editing && free;
    const signedOut = !view.signedIn && free && this.outgoing !== null;

    return view.canPush || unsaved || signedOut;
  }

  get pushConflicted(): boolean {
    return this.showPush && this.view.conflicts.length > 0;
  }

  get conflicts(): number {
    return this.showPush ? this.view.conflicts.length : 0;
  }

  get offerPull(): boolean {
    const asking: readonly NoticeKind[] = [
      NoticeKind.OutOfDate, NoticeKind.PullCutShort, NoticeKind.NeedsPull, NoticeKind.Publishing,
    ];

    return this.showPull && this.notices.some((notice) => asking.includes(notice.kind));
  }

  get pushTitle(): string {
    const { view, i18n } = this;

    if (this.pushConflicted) {
      return i18n.t('pushConflicts');
    }

    if (!this.pushEnabled) {
      return i18n.t('pushNothing');
    }

    if (this.pushReady) {
      return i18n.t(view.signedIn ? 'pushTitle' : 'pushSignInTitle');
    }

    if (view.needsPull && !view.pullCutShort) {
      return i18n.t('pushNeedsPull');
    }

    if (view.changes.some((change) => change.heldCode !== undefined || change.held !== undefined)) {
      return i18n.t('pushHeld');
    }

    return i18n.t('pushSee');
  }

  get notices(): BarNotice[] {
    const { view, i18n } = this;

    if (view.unreadableLink) {
      return [this.notice(NoticeKind.UnreadableLink, 'noticeUnreadableLink')];
    }

    if (this.removed) {
      return [{ ...this.notice(NoticeKind.Removed, 'noticeRemoved'), note: this.removedNote }];
    }

    if (this.offerSignIn) {
      return [this.notice(NoticeKind.SignIn, 'noticeRebaseSignIn')];
    }

    const notices: BarNotice[] = [];
    const { throttled } = view;

    if (throttled) {
      const minutes = WaitWords.say(throttled.minutes, i18n);
      notices.push(this.notice(NoticeKind.Throttled, 'noticeTryAgain', { minutes }));
    }

    if (this.closed) {
      const { closedMinutes } = this;

      notices.push(closedMinutes === null
        ? this.notice(NoticeKind.Unavailable, 'noticeClosed')
        : {
          ...this.notice(NoticeKind.Unavailable, 'noticeClosed'),
          text: i18n.t('noticeClosedFor', { wait: WaitWords.say(closedMinutes, i18n) }),
        });
    }

    if (view.shadowed !== null) {
      notices.push(this.notice(NoticeKind.Shadowed, 'noticeShadowed', { file: view.shadowed }));
    }

    if (view.problems.length > 0) {
      const problems = i18n.tn(view.problems.length, 'problem');

      notices.push({
        ...this.notice(NoticeKind.Problems, 'noticeProblems', { problems }),
        lines: view.problems,
      });
    }

    if (!this.local && view.rebasing) {
      notices.push(this.notice(NoticeKind.OutOfDate, 'noticeRebase'));
    }

    if (view.pullCutShort) {
      notices.push(this.notice(NoticeKind.PullCutShort, 'noticePullCutShort'));
    } else if (view.needsPull) {
      notices.push(this.notice(NoticeKind.NeedsPull, 'noticeNeedsPull'));
    }

    if (view.publishing) {
      notices.push(this.notice(NoticeKind.Publishing, 'noticePublishing'));
    }

    return notices;
  }

  private notice(
    kind: NoticeKind,
    key: string,
    values?: Readonly<Record<string, string>>,
  ): BarNotice {
    return {
      kind,
      label: this.i18n.t(`${key}Label`, values),
      text: this.i18n.t(key, values),
      note: null,
      lines: [],
    };
  }

  private static sendable(change: Change): boolean {
    const held = change.heldCode !== undefined || change.held !== undefined;
    const state = Enums.parse(ChangeState, change.state);

    return state !== undefined && RepositoryBarModel.SENDABLE.includes(state) && !held;
  }

  private static shown(count: number): number | null {
    return count > 0 ? count : null;
  }
}

export default RepositoryBarModel;
