import type { DiffRow as Row, ValueKind } from '@domain/record-diff';
import { useTranslator } from '@i18n/provider';
import type { Translator } from '@i18n/translator';
import { DiffSide } from './diff-side';
import DiffText from './diff-text';

const kindWord = (kind: ValueKind, i18n: Translator): string => (
  i18n.t(`kind${kind.charAt(0).toUpperCase()}${kind.slice(1)}`)
);

const DiffValue = ({ row, side }: { row: Row; side: DiffSide }) => {
  const i18n = useTranslator();
  const text = side === DiffSide.Before ? row.before : row.after;
  const classes = ['record-diff__value', `record-diff__value--${side}`];

  // WHY: only a value is tinted: a side with none (a record removed there) stays quiet.
  if (row.changed && text !== '') {
    classes.push('record-diff__value--changed');
  }

  const hint = side === DiffSide.After ? row.hint : null;

  return (
    <span className={classes.join(' ')}>
      {text ? <DiffText row={row} text={text} /> : <span className="record-diff__empty">—</span>}
      {hint && ' '}
      {hint && (
        <span className="record-diff__hint">
          {i18n.t('diffHint', { before: kindWord(hint[0], i18n), after: kindWord(hint[1], i18n) })}
        </span>
      )}
    </span>
  );
};

const DiffRow = ({ row }: { row: Row }) => (
  <>
    <span className="record-diff__label">{row.label}</span>
    <DiffValue row={row} side={DiffSide.Before} />
    <DiffValue row={row} side={DiffSide.After} />
  </>
);

export default DiffRow;
