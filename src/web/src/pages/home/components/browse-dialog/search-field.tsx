import { useLayoutEffect, useRef } from 'preact/hooks';
import PLAIN_TEXT from '@components/plain-text';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import { SearchMode } from '@models/search/browse-model';
import RecordSearchModel from '@models/search/record-search-model';
import { labelTip } from '@components/tooltip/tip';

const BOOK_TEXT_MAX = 200;

const MODES: readonly { mode: SearchMode; label: string }[] = [
  { mode: SearchMode.Books, label: 'searchBooks' },
  { mode: SearchMode.Records, label: 'searchRecords' },
];

const SearchField = () => {
  const i18n = useTranslator();

  const {
    mode, query, busy, setMode, setQuery,
  } = useSearch();

  const fieldRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    fieldRef.current?.focus();
  }, [mode]);

  const records = mode === SearchMode.Records;
  const hint = i18n.t(records ? 'recordsSearch' : 'browseSearch');

  return (
    <>
      <div className="browse__modes" role="group" {...labelTip(i18n.t('searchModeTitle'))}>
        {MODES.map((each) => (
          <button
            key={each.mode}
            className="browse__mode"
            type="button"
            data-mode={each.mode}
            aria-pressed={each.mode === mode ? 'true' : 'false'}
            disabled={busy}
            onClick={() => setMode(each.mode)}
          >
            {i18n.t(each.label)}
          </button>
        ))}
      </div>

      <input
        ref={fieldRef}
        className="browse__search"
        type="search"
        maxLength={records ? RecordSearchModel.MAX_TEXT : BOOK_TEXT_MAX}
        {...PLAIN_TEXT}
        autoComplete="off"
        placeholder={hint}
        aria-label={hint}
        value={query}
        disabled={busy}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
    </>
  );
};

export default SearchField;
