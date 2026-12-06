import type { RefObject } from 'preact';
import { useId, useMemo } from 'preact/hooks';
import { usePublish } from '@contexts/publish';
import type { PublishQuestion } from '@typings/publish-context';
import { useTranslator } from '@i18n/provider';
import RepositoryLabel from '@models/search/repository-label';

interface Props {
  question: PublishQuestion;
  firstRef: RefObject<HTMLInputElement | null>;
}

const RepositoryChoice = ({ question, firstRef }: Props) => {
  const i18n = useTranslator();
  const { choose } = usePublish();
  const labels = useMemo(() => new RepositoryLabel(i18n), [i18n]);
  const id = useId();

  return (
    <div className="publish__choice">
      <p className="dialog__reason">{i18n.t('publishChoose')}</p>
      <div className="publish__repositories">
        {question.repositories.map((repository, index) => (
          <label key={repository.address} className="publish__repository" htmlFor={`${id}-${index}`}>
            <input
              id={`${id}-${index}`}
              ref={index === 0 ? firstRef : null}
              className="publish__radio"
              type="radio"
              name="publish-repository"
              value={String(index)}
              checked={index === question.choice}
              onChange={() => choose(index)}
            />
            <span className="publish__repository-name">{labels.of(repository)}</span>
          </label>
        ))}
      </div>
    </div>
  );
};

export default RepositoryChoice;
