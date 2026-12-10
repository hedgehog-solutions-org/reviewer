import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
} from 'preact/hooks';
import Spinner from '@components/spinner';
import type { NewComment, Person } from '@typings/discussion';
import { useTranslator } from '@i18n/provider';
import DiscussionModel, { type MentionQuery } from '@models/discussion/discussion-model';
import ModKey from '@platform/mod-key';
import type { ComposerRegistry } from '../../types/composer-keys';
import MentionPicker from './mention-picker';
import useComposerKeys from './use-composer-keys';

interface Props {
  readonly people: readonly Person[];
  readonly me: string | null;
  readonly parent: string | null;
  readonly sending: boolean;
  readonly keys: ComposerRegistry;
  readonly autoFocus?: boolean;
  onSend(comment: NewComment): Promise<boolean>;
  onCancel?(): void;
}

const PICKER_SIZE = 8;
const COUNT_FROM = DiscussionModel.MAX_TEXT - 500;

const Composer = ({
  people, me, parent, sending, keys, autoFocus = false, onSend, onCancel,
}: Props) => {
  const i18n = useTranslator();
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef<number | null>(null);
  const [text, setText] = useState('');
  const [tagged, setTagged] = useState<readonly Person[]>([]);
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  // WHY: the pane sends one comment at a time; only the composer it was written in shows the wait.
  const [posting, setPosting] = useState(false);
  const matched = query ? DiscussionModel.matches(people, query.query, me) : [];
  const offered = matched.slice(0, PICKER_SIZE);
  const length = DiscussionModel.characters(text);
  const tooLong = length > DiscussionModel.MAX_TEXT;
  const blocked = text.trim() === '' || tooLong || sending;
  const placeholder = i18n.t(parent === null ? 'discussionPlaceholder' : 'discussionReplyPlaceholder');

  useEffect(() => {
    if (autoFocus) {
      areaRef.current?.focus();
    }
  }, [autoFocus]);

  useLayoutEffect(() => {
    const caret = caretRef.current;

    if (caret !== null && areaRef.current) {
      caretRef.current = null;
      areaRef.current.focus();
      areaRef.current.setSelectionRange(caret, caret);
    }
  });

  const follow = (area: HTMLTextAreaElement) => {
    setQuery(DiscussionModel.mentionQuery(area.value, area.selectionStart));
    setHighlighted(0);
  };

  const pick = useCallback((person: Person) => {
    if (!query || !areaRef.current) {
      return;
    }

    const caret = areaRef.current.selectionStart;
    const placed = DiscussionModel.insertMention(text, query, caret, person);
    setText(placed.text);
    setTagged((before) => [...before, person]);
    setQuery(null);
    caretRef.current = placed.caret;
  }, [query, text]);

  const send = useCallback(() => {
    if (blocked) {
      return;
    }

    const mentions = DiscussionModel.keptMentions(text, tagged).map((person) => person.id);

    setPosting(true);

    onSend({ text, parent, mentions }).then((sent) => {
      if (sent) {
        setText('');
        setTagged([]);
        setQuery(null);
      }
    }).catch(() => {}).finally(() => setPosting(false));
  }, [blocked, text, tagged, parent, onSend]);

  useComposerKeys(keys, areaRef, {
    offered,
    highlighted,
    highlight: setHighlighted,
    pick,
    send,
    closePicker: () => setQuery(null),
    onCancel,
  });

  return (
    <div className={parent === null ? 'discussion__composer' : 'discussion__composer discussion__composer--reply'}>
      <textarea
        ref={areaRef}
        className="discussion__input"
        value={text}
        rows={parent === null ? 3 : 2}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={sending}
        onInput={(event) => {
          setText(event.currentTarget.value);
          follow(event.currentTarget);
        }}
        onClick={(event) => follow(event.currentTarget)}
      />
      <MentionPicker offered={offered} highlighted={highlighted} onPick={pick} />
      <div className="discussion__send-row">
        <span className="discussion__hint">{i18n.t('discussionHint', { key: ModKey.label('Enter') })}</span>
        <span className={tooLong ? 'discussion__left discussion__left--over' : 'discussion__left'} hidden={length < COUNT_FROM}>
          {DiscussionModel.MAX_TEXT - length}
        </span>
        {onCancel && (
          <button className="dialog__button discussion__cancel" type="button" onClick={onCancel}>
            {i18n.t('cancel')}
          </button>
        )}
        <button className="dialog__button dialog__button--primary discussion__send" type="button" disabled={blocked} onClick={send}>
          {posting && sending && <Spinner inline />}
          {i18n.t(parent === null ? 'discussionSend' : 'discussionReply')}
        </button>
      </div>
    </div>
  );
};

export default Composer;
