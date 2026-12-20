import LetterSets, { type LetterSet } from '@models/letters/letter-sets';

interface Props {
  readonly set: LetterSet;
  readonly capitals: boolean;
  onPick(letter: string): void;
}

const ROW_CLASSES = ['letters__row', 'letters__row letters__row--home', 'letters__row letters__row--bottom'];

const KeyRows = ({ set, capitals, onPick }: Props) => (
  <div className="letters__keys">
    {set.rows.map((keys, row) => (
      <div key={keys[0]?.code} className={ROW_CLASSES[row] ?? 'letters__row'}>
        {keys.map(({ code, cap, letter }) => (
          <button
            key={code}
            className="letters__key"
            type="button"
            data-code={code}
            aria-keyshortcuts={cap}
            onClick={(event) => onPick(event.shiftKey ? LetterSets.capitalOf(letter) : letter)}
          >
            <span className="letters__cap" aria-hidden="true">{cap}</span>
            <span className="letters__letter">{capitals ? LetterSets.capitalOf(letter) : letter}</span>
          </button>
        ))}
      </div>
    ))}
  </div>
);

export default KeyRows;
