import { type RefObject, createPortal } from 'preact';
import { useRef } from 'preact/hooks';
import { useLetters } from '@contexts/letters';
import { useTranslator } from '@i18n/provider';
import LetterSets from '@models/letters/letter-sets';
import ModKey from '@platform/mod-key';
import KeyRows from './key-rows';
import TableFoot from './table-foot';
import useTableKeys from './use-table-keys';
import useTablePlace from './use-table-place';

interface Props {
  readonly anchorRef: RefObject<HTMLElement | null>;
}

const SET = LetterSets.EARLY_CYRILLIC;

// WHY: in <body>, as a dialog, so the pane it opens over does not clip it at the caret.
const LetterTable = ({ anchorRef }: Props) => {
  const i18n = useTranslator();
  const { place, pick } = useLetters();
  const rootRef = useRef<HTMLDivElement>(null);
  const { capitals } = useTableKeys(rootRef, anchorRef, SET);
  useTablePlace(rootRef, anchorRef, place);
  const name = i18n.t(SET.nameKey);

  return createPortal(
    <div
      ref={rootRef}
      className="letters"
      role="dialog"
      aria-label={name}
    >
      <div className="letters__head">
        <span className="letters__title">{name}</span>
        <kbd className="letters__kbd">{ModKey.ESCAPE_CAP}</kbd>
      </div>
      <KeyRows set={SET} capitals={capitals} onPick={pick} />
      <TableFoot cap={SET.rows[0]?.[0]?.cap ?? ''} typing={place !== null} capitals={capitals} />
    </div>,
    document.body,
  );
};

export default LetterTable;
