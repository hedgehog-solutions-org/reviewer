import { useTranslator } from '@i18n/provider';
import HeldReasons from '@models/commit/held-reasons';
import type { ChangeItem } from '@models/commit/local-changes-model';
import Problems from './problems';

const Standing = ({ item }: { item: ChangeItem }) => {
  const i18n = useTranslator();
  const { refusal } = item;

  return (
    <>
      {item.note && <p className="commit__note">{i18n.server(item.note)}</p>}
      {item.hint && <p className="commit__hint">{i18n.t(item.hint)}</p>}
      {item.moved && <p className="commit__moved">{i18n.t(item.moved.key, item.moved.values)}</p>}
      {item.held !== null && (
        <p className="commit__held">
          {new HeldReasons(i18n).sentence(item.held, item.change.textUnknown === true)}
        </p>
      )}
      {refusal && (
        <div className="commit__refusal">
          <p className="commit__refusal-line">
            {i18n.t('changeRefused', { message: refusal.message || refusal.code })}
          </p>
          <Problems problems={refusal.problems ?? []} />
        </div>
      )}
      {item.replacesElsewhere && <p className="commit__hint">{i18n.t('changeReplacesElsewhere')}</p>}
    </>
  );
};

export default Standing;
