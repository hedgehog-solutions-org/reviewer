import Enums from '@domain/enums';
import { HistoryAction } from '@domain/history';
import type { LastLine } from '@typings/history';
import type { Translator } from '@i18n/translator';

export interface LineParts {
  readonly when: string;
  readonly what: string;
  readonly who: string;
}

class LastLineText {
  private static readonly ACTIONS: Readonly<Partial<Record<HistoryAction, string>>> = {
    [HistoryAction.Created]: 'lineWordCreated',
    [HistoryAction.Changed]: 'lineWordChanged',
    [HistoryAction.Approved]: 'lineWordApproved',
    [HistoryAction.Accepted]: 'lineWordAccepted',
    [HistoryAction.Rejected]: 'lineWordRejected',
    [HistoryAction.Removed]: 'lineWordRemoved',
  };

  static of(line: LastLine, i18n: Translator, dates: (iso: string) => string): LineParts {
    const action = Enums.parse(HistoryAction, line.action);
    const key = action ? LastLineText.ACTIONS[action] : undefined;

    return { when: dates(line.at), what: key ? i18n.t(key) : line.action, who: line.by };
  }

  static text(parts: LineParts): string {
    return [parts.when, parts.what, parts.who].join(' · ');
  }
}

export default LastLineText;
