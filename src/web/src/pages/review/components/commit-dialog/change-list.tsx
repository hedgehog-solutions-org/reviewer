import type { RefObject } from 'preact';
import { useLayoutEffect, useMemo } from 'preact/hooks';
import Skeleton from '@components/skeleton';
import { RowPlace, useCommit } from '@contexts/commit';
import type { CommitListRow, CommitSheet } from '@typings/commit-context';
import { useSyncView } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import LocalEdges from '../../models/local-edges';
import CommitRow from './commit-row';

interface Props {
  readonly sheet: CommitSheet;
  readonly listRef: RefObject<HTMLUListElement | null>;
}

const rowId = (index: number) => `commit-row-${index}`;

const ChangeList = ({ sheet, listRef }: Props) => {
  const i18n = useTranslator();
  const view = useSyncView();
  const { select, tick } = useCommit();
  const edges = useMemo(() => new LocalEdges(view, i18n), [view, i18n]);
  const { rows, selected } = sheet;
  const active = rows.findIndex((row) => row.id === selected);

  useLayoutEffect(() => {
    const list = listRef.current;

    const press = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const id = target?.closest<HTMLElement>('[data-row]')?.dataset.row;

      if (id === undefined) {
        return;
      }

      if (target?.closest('.commit__tick')) {
        tick(id);
      }

      select(id);
    };

    // WHY: the rows are moved by the list's keys (Dialog onKey), which the lint rules cannot see.
    list?.addEventListener('click', press);

    return () => list?.removeEventListener('click', press);
  }, [listRef, select, tick]);

  const edgeOf = (row: CommitListRow) => {
    if (row.place === RowPlace.Description) {
      return edges.forDescription();
    }

    if (row.place === RowPlace.Status) {
      return edges.forPart(row.part);
    }

    return edges.forRecord(row.change?.items[0]?.change.record ?? '');
  };

  const loading = rows.length === 0 && !sheet.loaded;
  const empty = rows.length === 0 && sheet.loaded ? i18n.t('changesNone') : '';

  return (
    <>
      <ul
        ref={listRef}
        className="commit__list"
        role="listbox"
        tabIndex={0}
        aria-label={i18n.t('commitList')}
        aria-activedescendant={active === -1 ? undefined : rowId(active)}
        aria-busy={!sheet.loaded}
        hidden={rows.length === 0}
      >
        {rows.map((row, index) => (
          <CommitRow
            key={row.id}
            row={row}
            id={rowId(index)}
            selected={index === active}
            edge={row.place === RowPlace.Part ? null : edgeOf(row)}
          />
        ))}
      </ul>
      {loading && <Skeleton label={i18n.t('changesLoading')} rows={6} className="commit__skeleton" />}
      <p className="commit__empty" role="status" hidden={empty === ''}>{empty}</p>
    </>
  );
};

export default ChangeList;
