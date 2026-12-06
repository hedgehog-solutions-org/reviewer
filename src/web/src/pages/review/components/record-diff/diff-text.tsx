import type { DiffRow } from '@domain/record-diff';
import { useTranslator } from '@i18n/provider';
import MarkedWords from '../marked-words';

const MARKED = 'date';

const MARKED_PREFIX = 'fields.';

const DiffText = ({ row, text }: { row: DiffRow; text: string }) => {
  const i18n = useTranslator();

  if (row.key === 'type') {
    return <>{i18n.type(text)}</>;
  }

  if (row.key === MARKED || row.key.startsWith(MARKED_PREFIX)) {
    return <MarkedWords text={text} />;
  }

  return <>{text}</>;
};

export default DiffText;
