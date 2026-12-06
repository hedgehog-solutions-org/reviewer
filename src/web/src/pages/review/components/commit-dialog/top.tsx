import { useCommit } from '@contexts/commit';
import type { CommitSheet } from '@typings/commit-context';
import { useTranslator } from '@i18n/provider';
import cardOf from './card-of';
import ConflictCard from './conflict-card';
import Problems from './problems';
import RejectedCard from './rejected-card';

const Top = ({ sheet }: { sheet: CommitSheet }) => {
  const i18n = useTranslator();
  const { foldRejected } = useCommit();

  const {
    elsewhere, orphans, problems, conflicts, rejected, rejectedOpen,
  } = sheet;

  const shown = elsewhere > 0 || orphans.length > 0 || problems.length > 0
    || conflicts.length > 0 || rejected.length > 0;

  const n = rejected.length;

  return (
    <div className="commit__top" hidden={!shown}>
      {elsewhere > 0 && (
        <p className="commit__elsewhere">
          <strong className="commit__elsewhere-count">{i18n.t('elsewhere', { count: elsewhere })}</strong>
          {` ${i18n.t('elsewhereTitle')}`}
        </p>
      )}
      {orphans.length > 0 && (
        <div className="commit__error" role="alert">
          {orphans.map(({ key, message }) => <p key={key} className="commit__error-line">{message}</p>)}
        </div>
      )}
      <Problems problems={problems} titled />
      {conflicts.length > 0 && (
        <section className="commit__section commit__section--conflicts">
          <h4 className="commit__section-title">
            {`⚠ ${i18n.tc(conflicts.length, 'commitConflicts', { n: String(conflicts.length) })}`}
          </h4>
          {conflicts.map((item) => (
            <ConflictCard key={item.key} item={item} card={cardOf(sheet, item.key)} />
          ))}
        </section>
      )}
      {n > 0 && (
        <section className="commit__section commit__section--rejected">
          <button
            className="commit__fold"
            type="button"
            aria-expanded={rejectedOpen}
            onClick={foldRejected}
          >
            {`${rejectedOpen ? '▾' : '▸'} ✕ ${i18n.tc(n, 'commitRejected', { n: String(n) })}`}
          </button>
          {rejectedOpen && rejected.map((item) => (
            <RejectedCard key={item.key} item={item} card={cardOf(sheet, item.key)} />
          ))}
        </section>
      )}
    </div>
  );
};

export default Top;
