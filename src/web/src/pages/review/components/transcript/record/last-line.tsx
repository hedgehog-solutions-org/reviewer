import EmailChip from '@components/email-chip';
import type { HistoryTarget, ItemLine } from '@models/history/item-lines';

interface Props {
  readonly block: string;
  readonly line: ItemLine | null;
  onOpen(target: HistoryTarget): void;
}

const LastLine = ({ block, line, onOpen }: Props) => {
  const title = line ? [line.reviewTitle, line.title].filter(Boolean).join('. ') : '';

  return (
    <span className={`${block}__written`} hidden={line === null}>
      <button
        className={`${block}__last`}
        type="button"
        title={title}
        onClick={() => line && onOpen(line.opens)}
      >
        {line?.text ?? ''}
      </button>
      {line?.email && <EmailChip email={line.email} className={`${block}__email`} />}
    </span>
  );
};

export default LastLine;
