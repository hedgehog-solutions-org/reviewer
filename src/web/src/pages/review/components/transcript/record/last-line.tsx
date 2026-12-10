import type { HistoryTarget, ItemLine } from '@models/history/item-lines';
import { tip } from '@components/tooltip/tip';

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
        {...tip(title)}
        onClick={() => line && onOpen(line.opens)}
      >
        {line?.text ?? ''}
      </button>
    </span>
  );
};

export default LastLine;
