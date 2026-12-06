import { HistoryItem } from '@domain/history';
import { RefusalCode } from '@domain/sync';
import type {
  Published, Pulled, Pushed, SuggestionRefusal,
} from '@typings/sync';
import Enums from '@domain/enums';
import type { Translator } from '@i18n/translator';
import DiffLines from '../history/diff-lines';

class SyncReport {
  private static readonly SEPARATOR = ' · ';

  constructor(private readonly i18n: Translator) {}

  static troubled(
    pushed: Pushed,
    pulled: Pulled | null = null,
    first: Pulled | null = null,
  ): boolean {
    return pushed.needsPull || pushed.refused.length > 0 || (pushed.unknown ?? 0) > 0
      || [pulled, first].some((one) => one !== null
        && (SyncReport.pulledTroubled(one) || one.statusReset.length > 0));
  }

  static pulledTroubled(pulled: Pulled): boolean {
    return pulled.conflicts > 0 || SyncReport.keptAny(pulled)
      || SyncReport.superseded(pulled) > 0 || (pulled.rejected?.length ?? 0) > 0
      || (pulled.restored?.length ?? 0) > 0;
  }

  pulled(pulled: Pulled, partTitle: (id: string) => string = () => ''): string {
    const { i18n } = this;
    const accepted = pulled.accepted ?? 0;
    const rejected = pulled.rejected?.length ?? 0;
    const restored = pulled.restored?.length ?? 0;

    const other = SyncReport.keptAny(pulled) || SyncReport.superseded(pulled) > 0
      || accepted > 0 || rejected > 0 || restored > 0;

    const items: string[] = [];

    if (pulled.updated > 0 || pulled.conflicts > 0) {
      items.push(i18n.t('pulled', { records: i18n.tn(pulled.updated, 'record') }));
    } else if (!other) {
      items.push(i18n.t('pulledNothing'));
    }

    items.push(...this.pulledMore(pulled, partTitle));

    return items.join(SyncReport.SEPARATOR);
  }

  private pulledMore(pulled: Pulled, partTitle: (id: string) => string): string[] {
    const { i18n } = this;
    const accepted = pulled.accepted ?? 0;
    const rejected = pulled.rejected?.length ?? 0;
    const restored = pulled.restored?.length ?? 0;
    const items: string[] = [];

    if (pulled.conflicts > 0) {
      items.push(i18n.tn(pulled.conflicts, 'conflict'));
    }

    pulled.statusReset.forEach((part) => items.push(i18n.t('pulledStatusReset', { part })));
    const header = pulled.kept?.header ?? [];
    const label = DiffLines.labeller(HistoryItem.Description, null, [], i18n);

    if (header.length > 0) {
      items.push(i18n.t('pulledHeaderKept', { keys: header.map(label).join(', ') }));
    }

    (pulled.kept?.parts ?? []).forEach((id) => {
      items.push(i18n.t('pulledPartKept', { part: partTitle(id) || id }));
    });

    const superseded = SyncReport.superseded(pulled);

    if (superseded > 0) {
      items.push(i18n.tc(superseded, 'pulledSuperseded', { count: superseded }));
    }

    if (accepted > 0) {
      items.push(i18n.tc(accepted, 'pulledAccepted', { count: accepted }));
    }

    if (rejected > 0) {
      items.push(i18n.tc(rejected, 'pulledRejected', { count: rejected }));
    }

    if (restored > 0) {
      items.push(i18n.tc(restored, 'pulledRestored', { count: restored }));
    }

    return items;
  }

  pushed(
    pushed: Pushed,
    pulled: Pulled | null = null,
    partTitle: (id: string) => string = () => '',
    pulledFirst: Pulled | null = null,
  ): string {
    const { i18n } = this;
    const items: string[] = [];
    const unknown = pushed.unknown ?? 0;

    if (pushed.sent > 0) {
      items.push(i18n.t('pushedSent', { changes: i18n.tn(pushed.sent, 'change') }));
    }

    const applied = pushed.applied ?? 0;

    if (applied > 0) {
      items.push(i18n.t('pushedApplied', { count: applied }));
    }

    if (pushed.withdrawn > 0) {
      items.push(i18n.t('pushedWithdrawn', { suggestions: i18n.tn(pushed.withdrawn, 'suggestion') }));
    }

    if (items.length === 0) {
      const none = pushed.refused.length > 0 || pushed.needsPull || unknown > 0
        || (pulledFirst?.conflicts ?? 0) > 0;

      items.push(i18n.t(none ? 'pushedNone' : 'pushedNothing'));
    }

    const behind = pushed.refused.filter(SyncReport.isBehind);
    const other = pushed.refused.filter((refusal) => !SyncReport.isBehind(refusal));

    if (behind.length > 0) {
      items.push(i18n.t('pushedBehind', { count: behind.length }));
    } else if (pushed.needsPull && applied > 0 && pulled === null) {
      items.push(i18n.t('pushedConfirm'));
    } else if (pushed.needsPull) {
      items.push(i18n.t('pushedNeedsPull'));
    }

    const [first] = other;

    if (first) {
      items.push(i18n.t('pushedRefused', { count: other.length, message: first.message || first.code }));
    }

    if (unknown > 0) {
      items.push(i18n.tc(unknown, 'pushedUnknown', { count: unknown }));
    }

    if (pulled) {
      if (pulled.updated > 0) {
        items.push(i18n.t('pushedThenPulled', { records: i18n.tn(pulled.updated, 'record') }));
      }

      items.push(...this.pulledMore(pulled, partTitle));
    }

    return this.afterPulledFirst(items.join(SyncReport.SEPARATOR), pulledFirst, partTitle);
  }

  afterPulledFirst(
    line: string,
    pulledFirst: Pulled | null,
    partTitle: (id: string) => string = () => '',
  ): string {
    const brought = pulledFirst !== null
      && (pulledFirst.updated > 0 || this.pulledMore(pulledFirst, partTitle).length > 0);

    return brought ? [this.pulled(pulledFirst, partTitle), line].join(SyncReport.SEPARATOR) : line;
  }

  published(published: Published, repository: string): string {
    const items = [this.i18n.t('published', { repository })];

    if (!published.finished) {
      items.push(this.i18n.t('publishedUnfinished'));
    }

    return items.join(SyncReport.SEPARATOR);
  }

  private static superseded(pulled: Pulled): number {
    const { superseded } = pulled;

    return typeof superseded === 'number' && superseded > 0 ? superseded : 0;
  }

  private static keptAny(pulled: Pulled): boolean {
    const { kept } = pulled;

    return (kept?.header.length ?? 0) > 0 || (kept?.parts.length ?? 0) > 0;
  }

  private static isBehind(refusal: SuggestionRefusal): boolean {
    return Enums.parse(RefusalCode, refusal.code) === RefusalCode.Behind;
  }
}

export default SyncReport;
