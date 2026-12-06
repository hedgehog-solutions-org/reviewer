import { useLayoutEffect, useRef } from 'preact/hooks';
import PLAIN_TEXT from '@components/plain-text';
import { takeText } from './field-text';
import useValueHandle from './use-value-handle';

interface Props {
  readonly bookId: string;
  readonly recordId: string;
  readonly recordIndex: number;
  readonly fieldKey: string;
  readonly placeholder: string;
  readonly text: string;
}

const ValueField = ({
  bookId, recordId, recordIndex, fieldKey, placeholder, text,
}: Props) => {
  const ref = useRef<HTMLSpanElement>(null);

  const { locked } = useValueHandle(ref, {
    bookId, recordId, recordIndex, key: fieldKey,
  });

  useLayoutEffect(() => {
    // WHY: the value owns its content, written here and not as children: re-renders keep the caret.
    if (ref.current) {
      takeText(ref.current, text);
    }
  }, [text]);

  return (
    <span
      ref={ref}
      className="value"
      contentEditable="plaintext-only"
      {...PLAIN_TEXT}
      data-record={recordIndex}
      data-key={fieldKey}
      data-placeholder={placeholder}
      aria-readonly={locked ? 'true' : undefined}
    />
  );
};

export default ValueField;
