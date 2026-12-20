import { useRef } from 'preact/hooks';
import { useLetters } from '@contexts/letters';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import ModKey from '@platform/mod-key';
import { tip } from '@components/tooltip/tip';
import LetterTable from '../letter-table';
import LetterCopied from './letter-copied';

const GLYPH = 'Ѣ';

// WHY: while the note of a copy shows under the button, it stands in for the button's tip there.
const LettersButton = () => {
  const i18n = useTranslator();
  const { document: open } = useReview();
  const { shown, copied, toggle } = useLetters();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const title = i18n.t('lettersOpen', { keys: ModKey.label('L') });

  return (
    <span className="panel__letters">
      <button
        ref={buttonRef}
        className="panel__button panel__button--letters"
        type="button"
        aria-label={title}
        {...tip(copied === null ? title : null)}
        aria-expanded={shown}
        aria-haspopup="dialog"
        disabled={!open}
        onClick={toggle}
      >
        <span className="panel__glyph" aria-hidden="true">{GLYPH}</span>
      </button>
      <span className="panel__status" role="status">
        {copied !== null && <LetterCopied letter={copied} />}
      </span>
      {shown && <LetterTable anchorRef={buttonRef} />}
    </span>
  );
};

export default LettersButton;
