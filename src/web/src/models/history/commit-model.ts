import { HistoryAction, HistoryItem } from '@domain/history';
import type { BookCommit } from '@typings/history';
import type { Translator } from '@i18n/translator';

export interface CommitRow {
  readonly when: string;
  readonly who: string;
  readonly email: string | null;
  readonly message: string | null;
  readonly summary: string;
  readonly changes: string;
}

interface Clause {
  readonly action: HistoryAction;
  readonly noun: string | null;
  readonly count: number;
}

class CommitModel {
  private static readonly VERBS: Readonly<Record<HistoryAction, string>> = {
    [HistoryAction.Created]: 'bookCommitCreated',
    [HistoryAction.Changed]: 'bookCommitChanged',
    [HistoryAction.Suggested]: 'bookCommitSuggested',
    [HistoryAction.Approved]: 'bookCommitApproved',
    [HistoryAction.Accepted]: 'bookCommitAccepted',
    [HistoryAction.Rejected]: 'bookCommitRejected',
    [HistoryAction.Withdrawn]: 'bookCommitWithdrawn',
    [HistoryAction.Outdated]: 'bookCommitOutdated',
    [HistoryAction.Removed]: 'bookCommitRemoved',
  };

  private static readonly NOUNS: Readonly<Record<HistoryItem, string | null>> = {
    [HistoryItem.Record]: 'record',
    [HistoryItem.Status]: 'bookCommitStatus',
    [HistoryItem.Description]: null,
  };

  // WHY: what is done to a suggestion is counted as suggestions, whichever item it was of.
  private static readonly ON_SUGGESTIONS: Readonly<Partial<Record<HistoryAction, string>>> = {
    [HistoryAction.Suggested]: 'change',
    [HistoryAction.Approved]: 'suggestion',
    [HistoryAction.Withdrawn]: 'suggestion',
    [HistoryAction.Outdated]: 'suggestion',
  };

  constructor(
    private readonly i18n: Translator,
    private readonly when: (iso: string) => string,
  ) {}

  row(commit: BookCommit): CommitRow {
    return {
      when: this.when(commit.at),
      who: commit.by,
      email: commit.email ?? null,
      message: commit.message?.trim() ? commit.message : null,
      summary: this.summary(commit),
      changes: this.i18n.tn(commit.entries, 'change'),
    };
  }

  summary(commit: BookCommit): string {
    const { i18n } = this;
    const made = (item: HistoryItem, action: HistoryAction) => commit.counts[item]?.[action] ?? 0;
    const published = made(HistoryItem.Record, HistoryAction.Created);

    if (made(HistoryItem.Description, HistoryAction.Created) > 0 && published > 0) {
      return i18n.t('bookCommitPublished', { records: i18n.tn(published, 'record') });
    }

    const clauses = Object.values(HistoryAction).flatMap(
      (action) => CommitModel.clauses(commit, action),
    );

    const words: string[] = [];
    let before: string | null = null;

    clauses.forEach(({ action, noun, count }) => {
      let what = i18n.t('bookCommitDescription');

      if (noun !== null) {
        what = noun === before ? String(count) : i18n.tn(count, noun);
      }

      words.push(i18n.t(CommitModel.VERBS[action], { what }));
      before = noun;
    });

    return words.length > 0 ? words.join(', ') : i18n.tn(commit.entries, 'change');
  }

  private static clauses(commit: BookCommit, action: HistoryAction): Clause[] {
    const counted = Object.values(HistoryItem).map((item) => ({
      item, count: commit.counts[item]?.[action] ?? 0,
    })).filter(({ count }) => count > 0);

    const suggestions = CommitModel.ON_SUGGESTIONS[action];

    if (suggestions !== undefined) {
      const count = counted.reduce((sum, each) => sum + each.count, 0);

      return count > 0 ? [{ action, noun: suggestions, count }] : [];
    }

    return counted.map(({ item, count }) => ({ action, noun: CommitModel.NOUNS[item], count }));
  }
}

export default CommitModel;
