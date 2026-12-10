import { CardAction, useCommit } from '@contexts/commit';
import { useTranslator } from '@i18n/provider';
import type { ChangeItem } from '@typings/local-changes-model';
import { tip } from '@components/tooltip/tip';
import MarkedWords from '../marked-words';

interface TitleProps {
  readonly itemKey: string;
  readonly title: string;
  readonly selectable: boolean;
  readonly busy: boolean;
}

export const CardTitle = ({
  itemKey, title, selectable, busy,
}: TitleProps) => {
  const i18n = useTranslator();
  const { show } = useCommit();

  if (!selectable) {
    return <span className="commit__card-title"><MarkedWords text={title} /></span>;
  }

  return (
    <button
      type="button"
      className="commit__card-title commit__card-title--link"
      data-action={CardAction.Select}
      {...tip(i18n.t('selectTitle'))}
      disabled={busy}
      onClick={() => show(itemKey)}
    >
      <MarkedWords text={title} />
    </button>
  );
};

const CardHead = ({ item, busy }: { item: ChangeItem; busy: boolean }) => {
  const i18n = useTranslator();
  const kind = item.kindLabel === null ? String(item.change.kind) : i18n.t(item.kindLabel);

  return (
    <div className="commit__card-head">
      {(item.title || item.selectable) && (
        <CardTitle itemKey={item.key} title={item.title} selectable={item.selectable} busy={busy} />
      )}
      <span className="commit__kind">{kind}</span>
      {item.badge && item.badgeLabel && item.tone && (
        <span
          className={`commit__badge commit__badge--${item.tone}`}
          {...tip(item.badgeTitle ? i18n.t(item.badgeTitle) : null)}
        >
          {i18n.t(item.badgeLabel)}
        </span>
      )}
    </div>
  );
};

export default CardHead;
