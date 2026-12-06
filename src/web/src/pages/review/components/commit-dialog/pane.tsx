import { RowPlace } from '@contexts/commit';
import type { CommitSheet } from '@typings/commit-context';
import Enums from '@domain/enums';
import { ChangeKind } from '@domain/sync';
import { useTranslator } from '@i18n/provider';
import cardOf from './card-of';
import ChangeCard from './change-card';
import DescriptionCard from './description-card';

const Pane = ({ sheet }: { sheet: CommitSheet }) => {
  const i18n = useTranslator();
  const row = sheet.rows.find((found) => found.id === sheet.selected);

  if (row?.place === RowPlace.Part) {
    return (
      <section className="commit__pane">
        <h4 className="commit__pane-title">{row.partTitle}</h4>
        <p className="commit__hint">{i18n.t('commitPartHint')}</p>
      </section>
    );
  }

  return (
    <section className="commit__pane">
      {row?.change?.items.map((item) => {
        const card = cardOf(sheet, item.key);
        const described = Enums.parse(ChangeKind, item.change.kind) === ChangeKind.Description;

        return described
          ? <DescriptionCard key={item.key} item={item} card={card} parts={sheet.parts} />
          : <ChangeCard key={item.key} item={item} card={card} />;
      })}
    </section>
  );
};

export default Pane;
