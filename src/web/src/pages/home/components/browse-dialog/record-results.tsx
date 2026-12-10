import { useRef } from 'preact/hooks';
import { useSearch } from '@contexts/search';
import RecordHitText from '@models/search/record-hit-text';
import useFirstNewFocus from '../../hooks/use-first-new-focus';
import RecordHit from './record-hit';

interface Props {
  moreFocusedRef: { readonly current: boolean };
}

const RecordResults = ({ moreFocusedRef }: Props) => {
  const {
    groups, words, busy, hasMore, status, isHeld, downloadHit, openHeld,
  } = useSearch();

  const listRef = useRef<HTMLUListElement>(null);
  const keys = groups.flatMap((group) => group.rows.map((row) => row.key));
  useFirstNewFocus(listRef, keys, () => moreFocusedRef.current && !hasMore);

  return (
    <ul ref={listRef} className="browse__results" aria-busy={status?.loading ?? false}>
      {groups.map((group) => {
        const heading = RecordHitText.heading(group.book);

        return (
          <li key={group.rows[0]?.key ?? group.book.id} className="browse__group">
            <div className="browse__group-head">
              <span className="browse__group-title">{heading.title}</span>
              {heading.detail && <span className="browse__group-detail">{heading.detail}</span>}
            </div>

            <ul className="browse__hits">
              {group.rows.map((row) => (
                <RecordHit
                  key={row.key}
                  row={row}
                  words={words}
                  held={isHeld(row.hit.book.id)}
                  busy={busy}
                  onDownload={downloadHit}
                  onOpen={() => openHeld(row.hit.book.id, row.hit.record.id)}
                />
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
};

export default RecordResults;
