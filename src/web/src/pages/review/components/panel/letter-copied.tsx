import { useTranslator } from '@i18n/provider';
import ModKey from '@platform/mod-key';

const LETTER = '{letter}';
const KEYS = '{keys}';

// WHY: the sentence comes whole from the dictionary; the letter and the keys in it are drawn apart.
const LetterCopied = ({ letter }: { letter: string }) => {
  const i18n = useTranslator();
  const parts = i18n.t('lettersCopied').split(/(\{letter\}|\{keys\})/);

  return (
    <span className="letter-copied">
      {parts.map((part) => {
        if (part === LETTER) {
          return <span key={part} className="letter-copied__letter">{letter}</span>;
        }

        if (part === KEYS) {
          return (
            <span key={part} className="letter-copied__keys">
              {ModKey.caps('V').map((cap) => <kbd key={cap} className="letter-copied__kbd">{cap}</kbd>)}
            </span>
          );
        }

        return part;
      })}
    </span>
  );
};

export default LetterCopied;
