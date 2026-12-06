import type { Person } from '@typings/discussion';
import { useTranslator } from '@i18n/provider';

interface Props {
  readonly offered: readonly Person[];
  readonly highlighted: number;
  onPick(person: Person): void;
}

const MentionPicker = ({ offered, highlighted, onPick }: Props) => {
  const i18n = useTranslator();

  return (
    <ul
      className="discussion__picker"
      role="listbox"
      aria-label={i18n.t('discussionTagTitle')}
      hidden={offered.length === 0}
    >
      {offered.map((person, index) => (
        <li
          key={person.id}
          className={index === highlighted ? 'discussion__pick discussion__pick--on' : 'discussion__pick'}
          role="option"
          aria-selected={index === highlighted}
          // WHY: the textarea keeps the focus, so the caret stays where the name goes.
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(person);
          }}
        >
          {person.name}
        </li>
      ))}
    </ul>
  );
};

export default MentionPicker;
