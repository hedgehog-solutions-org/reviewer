import {
  useCallback, useEffect, useState,
} from 'preact/hooks';
import type { Answer } from '@api/answer';
import type { RepositoryList } from '@typings/repository';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import type { Translator } from '@i18n/translator';
import refusalSentence from '@models/refusal-sentence';
import RepositoriesModel from '@models/search/repositories-model';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

export interface Problem {
  say(i18n: Translator): string;
}

export interface ListedRepositories {
  readonly model: RepositoriesModel;
  readonly loading: boolean;
  readonly problem: Problem | null;
  readonly drawn: number;
  readonly aliveRef: { readonly current: boolean };
  read(): Promise<void>;
  redraw(): void;
  setProblem(problem: Problem | null): void;
}

const problemOf = (answer: Answer<RepositoryList> | null): Problem => ({
  say: (i18n) => (answer
    ? refusalSentence(answer, i18n)
    : i18n.t('notResponding')),
});

const useListedRepositories = (): ListedRepositories => {
  const { repositories } = useServices();
  const i18n = useTranslator();
  const [model] = useState(() => new RepositoriesModel(i18n));
  model.translate(i18n);
  const [drawn, setDrawn] = useState(0);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<Problem | null>(null);
  const aliveRef = useAliveRef();
  const { run: readList } = useRequest(() => repositories.getAll());
  const { run: askNames } = useRequest(() => repositories.refresh());
  const redraw = useCallback(() => setDrawn((count) => count + 1), []);

  const read = useCallback(async () => {
    const answer = await readList();

    if (!aliveRef.current) {
      return;
    }

    if (answer?.ok) {
      model.take(answer.data);
      setProblem(null);
    } else {
      setProblem(problemOf(answer));
    }

    setLoading(false);
    redraw();
  }, [aliveRef, readList, model, redraw]);

  // WHY: the list is shown as it was last known, then each repository is asked its name of now.
  const rename = useCallback(async () => {
    const answer = await askNames();

    if (aliveRef.current && answer?.ok && !model.busy) {
      model.take(answer.data);
      redraw();
    }
  }, [aliveRef, askNames, model, redraw]);

  useEffect(() => {
    read().then(rename).catch(reportBug);
  }, [read, rename]);

  return {
    model, loading, problem, drawn, aliveRef, read, redraw, setProblem,
  };
};

export default useListedRepositories;
