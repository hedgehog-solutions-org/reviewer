import type { Ref } from 'preact';
import BookDocument, { type PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import type { HistoryTarget } from '@models/history/item-lines';
import type { ItemMarks } from '../../../models/drawn-marks';
import EdgeMark from '../record/edge-mark';
import LastLine from '../record/last-line';
import MarkChip from '../record/mark-chip';
import StatusChoice from './status-choice';

const CONTROLS = '.part__status, .part__sync, .part__written';

interface Props {
  readonly headRef: Ref<HTMLDivElement>;
  readonly part: Part;
  readonly marks: ItemMarks;
  readonly open: boolean;
  readonly meta: string;
  readonly locked: boolean;
  readonly redrawn: number;
  onToggle(): void;
  onStatus(status: PartStatus): void;
  onChip(): void;
  onLine(target: HistoryTarget): void;
}

const PartHeading = ({
  headRef, part, marks, open, meta, locked, redrawn, onToggle, onStatus, onChip, onLine,
}: Props) => {
  const click = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest(CONTROLS)) {
      return;
    }

    onToggle();
  };

  const key = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) {
      return;
    }

    event.preventDefault();
    onToggle();
  };

  return (
    <div
      ref={headRef}
      className={open ? 'part__head part__head--open' : 'part__head'}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onClick={click}
      onKeyDown={key}
    >
      <EdgeMark block="part" edge={marks.edge} />
      <span className="part__title">{part.title || part.id}</span>
      <MarkChip block="part" mark={marks.mark} onPress={onChip} />
      <span className="part__meta">{meta}</span>
      <LastLine block="part" line={marks.line} onOpen={onLine} />
      <StatusChoice
        status={BookDocument.statusOf(part)}
        locked={locked}
        redrawn={redrawn}
        onChoose={onStatus}
      />
    </div>
  );
};

export default PartHeading;
