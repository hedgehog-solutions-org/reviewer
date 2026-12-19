import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import Spinner from '@components/spinner';
import { useTranslator } from '@i18n/provider';
import type { ResultsMore } from '@typings/search-context';
import useFirstNewFocus from '../../hooks/use-first-new-focus';

interface Props {
  kind: string;
  title: string;
  count: number;
  keys: readonly string[];
  more: ResultsMore | null;
  busy: boolean;
  children: ComponentChildren;
}

// WHY: one kind of thing found in a place, with the rest of it a press away.
const ResultList = ({
  kind, title, count, keys, more, busy, children,
}: Props) => {
  const i18n = useTranslator();
  const listRef = useRef<HTMLUListElement>(null);
  const moreFocusedRef = useRef(false);
  useFirstNewFocus(listRef, keys, () => moreFocusedRef.current && more === null);

  return (
    <div className={`browse__kind browse__kind--${kind}`}>
      <h5 className="browse__kind-head">
        <span className="browse__kind-title">{title}</span>
        <span className="browse__kind-count">{more ? `${count}+` : count}</span>
      </h5>

      <ul ref={listRef} className="browse__list">{children}</ul>

      {more && (
        <button
          className="dialog__button browse__more"
          type="button"
          disabled={more.loading || busy}
          onClick={more.load}
          onFocus={() => {
            moreFocusedRef.current = true;
          }}
          onBlur={() => {
            moreFocusedRef.current = false;
          }}
        >
          {more.loading && <Spinner inline />}
          {i18n.t(more.loading ? 'browseMoreLoading' : 'browseMore')}
        </button>
      )}
    </div>
  );
};

export default ResultList;
