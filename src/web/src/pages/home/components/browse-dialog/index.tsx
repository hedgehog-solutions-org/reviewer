import { useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import { SearchProvider, useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import { SearchMode } from '@models/search/browse-model';
import BookResults from './book-results';
import RecordResults from './record-results';
import RepositoryChoice from './repository-choice';
import ResultsStatus from './results-status';
import SearchField from './search-field';

interface Props {
  onClose(): void;
}

const Browse = ({ onClose }: Props) => {
  const i18n = useTranslator();
  const { mode, busy, submit } = useSearch();
  const moreFocusedRef = useRef(false);

  return (
    <Dialog title={i18n.t('browseTitle')} className="browse" boxClassName="browse__box" mayCancel={!busy} onCancel={onClose}>
      <form
        className="browse__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <RepositoryChoice />
        <SearchField />
      </form>

      {mode === SearchMode.Records
        ? <RecordResults moreFocusedRef={moreFocusedRef} />
        : <BookResults moreFocusedRef={moreFocusedRef} />}

      <ResultsStatus
        onMoreFocus={(focused) => {
          moreFocusedRef.current = focused;
        }}
      />

      <div className="dialog__buttons browse__buttons">
        <button className="dialog__button browse__close" type="button" disabled={busy} onClick={onClose}>
          {i18n.t('close')}
        </button>
      </div>
    </Dialog>
  );
};

const BrowseDialog = ({ onClose }: Props) => (
  <SearchProvider><Browse onClose={onClose} /></SearchProvider>
);

export default BrowseDialog;
