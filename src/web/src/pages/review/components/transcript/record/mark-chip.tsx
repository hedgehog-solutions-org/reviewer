import { useTranslator } from '@i18n/provider';
import ChangeTones from '@models/commit/change-tones';
import { tip } from '@components/tooltip/tip';
import type { RecordMark } from '../../../models/record-marks';

interface Props {
  readonly block: string;
  readonly mark: RecordMark | null;
  onPress(): void;
}

const MarkChip = ({ block, mark, onPress }: Props) => {
  const i18n = useTranslator();
  const tone = mark ? ChangeTones.of(mark.kind) : null;

  return (
    <button
      className={tone ? `${block}__sync ${block}__sync--${tone}` : `${block}__sync`}
      type="button"
      hidden={mark === null}
      {...tip(mark?.title)}
      aria-label={mark ? i18n.t('markSpoken', { mark: mark.label, detail: mark.title }) : undefined}
      onClick={onPress}
    >
      {mark?.label ?? ''}
    </button>
  );
};

export default MarkChip;
