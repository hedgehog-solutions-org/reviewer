import { useLayoutEffect, useRef } from 'preact/hooks';
import memo from '@components/memo';
import type { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import { useTranslator } from '@i18n/provider';
import ChangeTones from '@models/commit/change-tones';
import type { HistoryTarget } from '@models/history/item-lines';
import type { ChangeTarget } from '@typings/local-changes-model';
import type { MarksOf } from '../../../models/drawn-marks';
import PartMeta from '../../../models/part-meta';
import RecordCard from '../record';
import PartHeading from './part-heading';

interface Props {
  readonly bookId: string;
  readonly part: Part;
  readonly marks: MarksOf;
  readonly first: number;
  readonly open: boolean;
  readonly selected: number;
  readonly done: ReadonlySet<string>;
  readonly locked: boolean;
  readonly redrawn: number;
  onToggle(partId: string): void;
  onStatus(partId: string, status: PartStatus): void;
  onTick(index: number, done: boolean): void;
  onChip(target: ChangeTarget): void;
  onLine(target: HistoryTarget): void;
}

const PartSectionView = ({
  bookId, part, marks, first, open, selected, done, locked, redrawn, onToggle, onStatus,
  onTick, onChip, onLine,
}: Props) => {
  const i18n = useTranslator();
  const headRef = useRef<HTMLDivElement>(null);
  const foldedFromRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const before = foldedFromRef.current;
    foldedFromRef.current = null;
    const head = headRef.current;
    const transcript = head?.closest('.transcript');

    if (open || before === null || !head || !transcript) {
      return;
    }

    transcript.scrollTop += head.getBoundingClientRect().top - before;
  }, [open]);

  const toggle = () => {
    const head = headRef.current;

    if (open && head) {
      foldedFromRef.current = head.getBoundingClientRect().top;
    }

    onToggle(part.id);
  };

  const own = marks.part(part.id);
  const tone = own.mark ? ChangeTones.of(own.mark.kind) : null;

  const className = ['part', tone && `part--tone-${tone}`, own.line?.notReviewed && 'part--unreviewed']
    .filter(Boolean).join(' ');

  return (
    <section className={className} data-part={part.id}>
      <PartHeading
        headRef={headRef}
        part={part}
        marks={own}
        open={open}
        meta={PartMeta.of(part, done)}
        locked={locked}
        redrawn={redrawn}
        onToggle={toggle}
        onStatus={(status) => onStatus(part.id, status)}
        onChip={() => onChip({ part: part.id })}
        onLine={onLine}
      />
      <div className="part__body" hidden={!open}>
        {!part.records.length && <div className="part__empty">{i18n.t('partEmpty')}</div>}
        {open && part.records.map((record, n) => (
          <RecordCard
            key={record.id}
            bookId={bookId}
            record={record}
            marks={marks.record(record.id)}
            fields={part.fields}
            index={first + n}
            selected={first + n === selected}
            done={done.has(record.id)}
            locked={locked}
            redrawn={redrawn}
            onTick={onTick}
            onChip={onChip}
            onLine={onLine}
          />
        ))}
      </div>
    </section>
  );
};

const PartSection = memo(PartSectionView);

export default PartSection;
