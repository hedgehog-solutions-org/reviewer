import { PartStatus } from '@domain/book';
import Enums from '@domain/enums';
import { useTranslator } from '@i18n/provider';
import { labelTip } from '@components/tooltip/tip';
import useHeld from '../use-held';
import usePendingChoice from '../use-pending-choice';

interface Props {
  readonly status: PartStatus;
  readonly locked: boolean;
  readonly redrawn: number;
  onChoose(status: PartStatus): void;
}

const StatusChoice = ({
  status, locked, redrawn, onChoose,
}: Props) => {
  const i18n = useTranslator();
  const { ref, hold } = useHeld<HTMLSelectElement>(locked);
  const [chosen, choose] = usePendingChoice(status, redrawn);
  const done = status === PartStatus.Done;

  return (
    <select
      className={done ? 'part__status part__status--done' : 'part__status'}
      {...labelTip(i18n.t('statusTitle'))}
      ref={ref}
      value={chosen}
      onMouseDown={hold}
      onKeyDown={hold}
      onClick={hold}
      onChange={(event) => {
        const value = Enums.parse(PartStatus, event.currentTarget.value) ?? PartStatus.Draft;
        choose(value);
        onChoose(value);
      }}
    >
      {Object.values(PartStatus).map((value) => (
        <option key={value} value={value}>{i18n.t(value)}</option>
      ))}
    </select>
  );
};

export default StatusChoice;
