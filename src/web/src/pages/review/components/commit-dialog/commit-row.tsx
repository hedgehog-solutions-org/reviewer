import { useLayoutEffect, useRef } from 'preact/hooks';
import { RowPlace } from '@contexts/commit';
import type { CommitListRow } from '@typings/commit-context';
import { useTranslator } from '@i18n/provider';
import type { Translator } from '@i18n/translator';
import { PartTick } from '@models/commit/commit-selection';
import HeldReasons from '@models/commit/held-reasons';
import { tip } from '@components/tooltip/tip';
import type { LocalEdge } from '../../models/local-edges';
import MarkedWords from '../marked-words';
import statusWord from './status-word';

interface Props {
  readonly row: CommitListRow;
  readonly id: string;
  readonly selected: boolean;
  readonly edge: LocalEdge | null;
}

const tickTitle = (row: CommitListRow, i18n: Translator): string => {
  const blocked = row.change?.items.find((item) => item.held !== null);

  if (blocked) {
    return new HeldReasons(i18n).sentence(blocked.held ?? '', blocked.change.textUnknown === true);
  }

  if (row.waitsForRecords) {
    return i18n.t('commitStatusFirst');
  }

  return row.tickable ? i18n.t('commitTick') : '';
};

const Name = ({ row }: { row: CommitListRow }) => {
  const i18n = useTranslator();
  const [first] = row.change?.items ?? [];

  if (row.place === RowPlace.Description) {
    return <>{i18n.t('changesDescriptionTitle')}</>;
  }

  if (row.place === RowPlace.Status) {
    const status = statusWord(first?.change.after, i18n);

    return <>{i18n.t('commitStatusRow', { part: row.partTitle, status })}</>;
  }

  return (
    <>
      {row.change?.no != null && `${row.change.no} · `}
      <MarkedWords text={first?.title ?? ''} />
    </>
  );
};

const Where = ({ row }: { row: CommitListRow }) => {
  const i18n = useTranslator();
  const items = row.change?.items ?? [];
  const held = items.find((item) => item.held !== null)?.held ?? null;
  const badge = items.find((item) => item.badgeLabel !== null)?.badgeLabel ?? null;
  let text = '';

  if (held !== null) {
    text = new HeldReasons(i18n).reason(held);
  } else if (badge !== null) {
    text = i18n.t(badge);
  }

  const className = held === null ? 'commit__where' : 'commit__where commit__where--held';

  return <span className={className} {...tip(text)}>{text}</span>;
};

const CommitRow = ({
  row, id, selected, edge,
}: Props) => {
  const i18n = useTranslator();
  const part = row.place === RowPlace.Part;
  const classes = ['commit__row', part && 'commit__row--part', selected && 'commit__row--selected'];
  const mixed = part && row.partTick === PartTick.Some;
  const whole = part ? row.partTick === PartTick.All : row.ticked;
  const tickRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLLIElement>(null);

  useLayoutEffect(() => {
    if (tickRef.current) {
      tickRef.current.indeterminate = mixed;
    }
  }, [mixed]);

  useLayoutEffect(() => {
    if (selected) {
      rowRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  const kinds = (row.change?.items ?? []).map((item) => (
    item.kindLabel === null ? String(item.change.kind) : i18n.t(item.kindLabel)));

  return (
    <li
      ref={rowRef}
      className={classes.filter(Boolean).join(' ')}
      id={id}
      data-row={row.id}
      role="option"
      aria-selected={selected}
      aria-checked={mixed ? 'mixed' : whole}
    >
      <input
        ref={tickRef}
        className="commit__tick"
        type="checkbox"
        tabIndex={-1}
        aria-hidden="true"
        checked={whole}
        disabled={!row.tickable}
        {...tip(part ? i18n.t('commitPartHint') : tickTitle(row, i18n))}
      />
      {!part && (
        <span
          className={['commit__edge', edge && `commit__edge--${edge.kind}`].filter(Boolean).join(' ')}
          {...tip(edge?.title)}
        />
      )}
      <span className="commit__name">
        {part ? i18n.t('commitPartRow', { part: row.partTitle, count: String(row.count) }) : <Name row={row} />}
      </span>
      {!part && <span className="commit__kind">{kinds.join(', ')}</span>}
      {!part && <Where row={row} />}
    </li>
  );
};

export default CommitRow;
