import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import Skeleton from '@components/skeleton';
import { type HistorySheet, HistoryStatus, useHistory } from '@contexts/history';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import type { Translator } from '@i18n/translator';
import DiffLines from '@models/history/diff-lines';
import HistoryModel from '@models/history/history-model';
import { labelTip } from '@components/tooltip/tip';
import EntryRow from './entry-row';
import HistoryTitle from './history-title';

const statusText = (sheet: HistorySheet, i18n: Translator): string | null => {
  switch (sheet.status) {
    case HistoryStatus.Loading:
      return null;
    case HistoryStatus.Failed:
      return sheet.failure;
    default:
      return sheet.entries.length === 0 ? i18n.t('historyEmpty') : null;
  }
};

const HistoryBox = ({ sheet }: { sheet: HistorySheet }) => {
  const i18n = useTranslator();
  const { close } = useHistory();
  const { document: book } = useReview();
  const closeRef = useRef<HTMLButtonElement>(null);
  const { target } = sheet;
  const parts = book?.parts ?? [];
  const heading = HistoryModel.heading(target, book?.entries ?? [], parts);

  const { labels, values } = useMemo(() => ({
    labels: DiffLines.labeller(
      target.item,
      HistoryModel.partOf(target, book?.entries ?? []),
      book?.parts ?? [],
      i18n,
    ),
    values: DiffLines.values(i18n, book?.parts ?? []),
  }), [target, book, i18n]);

  const rows = useMemo(() => HistoryModel.keyed(HistoryModel.rows(sheet.entries)), [sheet.entries]);

  useLayoutEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const active = document.activeElement;

    // WHY: asked again, a row that had the focus may be gone: the focus stays in the dialog.
    if (!active || active === document.body) {
      closeRef.current?.focus({ preventScroll: true });
    }
  }, [sheet.entries]);

  const failed = sheet.status === HistoryStatus.Failed;
  const loading = sheet.status === HistoryStatus.Loading;
  const status = statusText(sheet, i18n);
  const listed = status === null && !loading;

  return (
    <Dialog
      title={HistoryModel.spokenTitle(heading, i18n)}
      className="history"
      boxClassName="history__box"
      hideTitle
      onCancel={close}
    >
      <header className="history__head">
        <h3 className="dialog__title history__title"><HistoryTitle heading={heading} i18n={i18n} /></h3>
        <button
          ref={closeRef}
          className="history__close"
          type="button"
          {...labelTip(i18n.t('close'))}
          onClick={close}
        >
          ×
        </button>
      </header>
      <p className="history__hint" hidden={!sheet.diffsHidden || failed}>
        {sheet.diffsHidden ? i18n.t('historySignIn') : ''}
      </p>
      <p
        className={failed ? 'history__status history__status--error' : 'history__status'}
        role="status"
        hidden={status === null}
      >
        {status ?? ''}
      </p>
      {loading && <Skeleton label={i18n.t('historyLoading')} className="history__skeleton" />}
      <ol className="history__list" aria-busy={loading} hidden={!listed}>
        {listed && rows.map(({ key, row }) => (
          <EntryRow key={key} row={row} labels={labels} values={values} />
        ))}
      </ol>
    </Dialog>
  );
};

const HistoryDialog = () => {
  const { sheet } = useHistory();

  return sheet ? <HistoryBox sheet={sheet} /> : null;
};

export default HistoryDialog;
