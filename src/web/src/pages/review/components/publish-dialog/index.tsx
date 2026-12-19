import { useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import Emphasised from '@components/emphasised';
import Spinner from '@components/spinner';
import { PublishStep, usePublish } from '@contexts/publish';
import type { PublishQuestion } from '@typings/publish-context';
import { useTranslator } from '@i18n/provider';
import CandidateBooks from './candidate-books';
import PublishButtons from './publish-buttons';
import RepositoryChoice from './repository-choice';
import usePublishFocus from './use-publish-focus';

const PublishBox = ({ question }: { question: PublishQuestion }) => {
  const i18n = useTranslator();
  const { cancel } = usePublish();
  const firstRef = useRef<HTMLInputElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  usePublishFocus(question.focus, { first: firstRef, go: goRef, again: againRef });
  const { busy, error, problems } = question;

  return (
    <Dialog
      title={i18n.t('publishDialogTitle')}
      className={busy ? 'publish publish--busy' : 'publish'}
      boxClassName="publish__box"
      mayCancel={!busy}
      onCancel={cancel}
      busy={busy}
    >
      {question.step === PublishStep.Choose && (
        <RepositoryChoice question={question} firstRef={firstRef} />
      )}

      <p className="publish__question" hidden={!question.question}>
        {question.step === PublishStep.Checking && <Spinner inline />}
        <Emphasised text={question.question} strong={question.named} className="publish__named" />
      </p>

      <CandidateBooks question={question} />

      <p className="publish__error" hidden={!error}>{error}</p>
      <ul className="publish__problems" hidden={problems.length === 0}>
        {problems.map((problem, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={index} className="publish__problem">{problem}</li>
        ))}
      </ul>
      <PublishButtons question={question} goRef={goRef} againRef={againRef} />
    </Dialog>
  );
};

const PublishDialog = () => {
  const { question } = usePublish();

  return question ? <PublishBox question={question} /> : null;
};

export default PublishDialog;
