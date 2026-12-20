import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import ApproxIcon from '@components/icons/approx';
import ChevronDownIcon from '@components/icons/chevron-down';
import SearchIcon from '@components/icons/search';
import PLAIN_TEXT from '@components/plain-text';
import { PopoverRole } from '@components/popover';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';

// WHY: a search for books takes this much; one for records refuses a longer text by itself.
const BOOK_TEXT_MAX = 200;

interface Props {
  matchRef: RefObject<HTMLButtonElement | null>;
  matchOpen: boolean;
  onMatch(): void;
}

// WHY: what to look for, and at its end how close a word must be to it.
const SearchField = ({ matchRef, matchOpen, onMatch }: Props) => {
  const i18n = useTranslator();

  const {
    query, filters, busy, setQuery,
  } = useSearch();

  const fieldRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    fieldRef.current?.focus();
  }, []);

  const hint = i18n.t('browseSearch');

  return (
    <div className="browse__field">
      <label className="browse__field-label" htmlFor="browse-search">
        <SearchIcon className="browse__field-icon" />

        <input
          ref={fieldRef}
          id="browse-search"
          className="browse__search"
          type="search"
          maxLength={BOOK_TEXT_MAX}
          {...PLAIN_TEXT}
          autoComplete="off"
          placeholder={hint}
          aria-label={hint}
          value={query}
          disabled={busy}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      <button
        ref={matchRef}
        className={matchOpen ? 'browse__match-control browse__match-control--open' : 'browse__match-control'}
        type="button"
        aria-haspopup={PopoverRole.Menu}
        aria-expanded={matchOpen ? 'true' : 'false'}
        disabled={busy}
        onClick={onMatch}
      >
        <ApproxIcon className="browse__match-icon" />
        <span className="browse__match-text">{i18n.t('searchMatch', { match: filters.match })}</span>
        <ChevronDownIcon className="browse__match-down" />
      </button>
    </div>
  );
};

export default SearchField;
