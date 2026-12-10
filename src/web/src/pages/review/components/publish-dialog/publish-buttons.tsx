import type { RefObject } from 'preact';
import Spinner from '@components/spinner';
import { PublishStep, usePublish } from '@contexts/publish';
import type { PublishQuestion } from '@typings/publish-context';
import { useTranslator } from '@i18n/provider';

const GO_LABELS: Partial<Readonly<Record<PublishStep, string>>> = {
  [PublishStep.Choose]: 'publishNext',
  [PublishStep.Confirm]: 'publishButton',
  [PublishStep.Duplicates]: 'publishAnyway',
  [PublishStep.UnknownUnlisted]: 'publishForce',
};

interface Props {
  question: PublishQuestion;
  goRef: RefObject<HTMLButtonElement | null>;
  againRef: RefObject<HTMLButtonElement | null>;
}

const PublishButtons = ({ question, goRef, againRef }: Props) => {
  const i18n = useTranslator();
  const { cancel, again, go } = usePublish();
  const { step, busy } = question;
  const waitsToPublish = busy && step !== PublishStep.Checking;

  return (
    <div className="dialog__buttons">
      <button className="dialog__button publish__cancel" type="button" disabled={busy} onClick={cancel}>
        {i18n.t('cancel')}
      </button>
      <button
        ref={againRef}
        className="dialog__button publish__again"
        type="button"
        hidden={step !== PublishStep.Unknown}
        disabled={busy}
        onClick={again}
      >
        {question.again}
      </button>
      <button
        ref={goRef}
        className="dialog__button dialog__button--primary publish__go"
        type="button"
        hidden={step === PublishStep.Unknown || step === PublishStep.Checking}
        disabled={busy}
        onClick={go}
      >
        {waitsToPublish && <Spinner inline />}
        {i18n.t(waitsToPublish ? 'publishing' : GO_LABELS[step] ?? 'publishButton')}
      </button>
    </div>
  );
};

export default PublishButtons;
