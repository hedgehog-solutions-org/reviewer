import { useState } from 'preact/hooks';
import { useCommit } from '@contexts/commit';
import { useTranslator } from '@i18n/provider';
import PushMessage from '@models/commit/push-message';

const MessageField = () => {
  const i18n = useTranslator();
  const { message, setMessage } = useCommit();
  const [text, setText] = useState(message);

  return (
    <textarea
      className="commit__message"
      rows={2}
      maxLength={PushMessage.MOST}
      placeholder={i18n.t('commitMessagePlaceholder')}
      aria-label={i18n.t('commitMessagePlaceholder')}
      value={text}
      onInput={(event) => {
        setText(event.currentTarget.value);
        setMessage(event.currentTarget.value);
      }}
    />
  );
};

export default MessageField;
