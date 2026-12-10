import { useId } from 'preact/hooks';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import useHeld from '../use-held';
import usePendingChoice from '../use-pending-choice';

interface Props {
  readonly done: boolean;
  readonly locked: boolean;
  readonly redrawn: number;
  onTick(done: boolean): void;
}

const DoneTick = ({
  done, locked, redrawn, onTick,
}: Props) => {
  const i18n = useTranslator();
  const id = useId();
  const { ref, hold } = useHeld<HTMLInputElement>(locked);
  const [checked, choose] = usePendingChoice(done, redrawn);

  return (
    <label className="record__done" {...tip(i18n.t('doneTitle'))} htmlFor={id}>
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className="record__tick"
        checked={checked}
        onMouseDown={hold}
        onKeyDown={hold}
        onClick={hold}
        onChange={(event) => {
          const ticked = event.currentTarget.checked;
          choose(ticked);
          onTick(ticked);
        }}
      />
      {i18n.t('done')}
    </label>
  );
};

export default DoneTick;
