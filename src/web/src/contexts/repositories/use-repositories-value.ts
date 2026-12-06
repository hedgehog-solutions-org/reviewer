import { useCallback, useMemo, useState } from 'preact/hooks';
import { useTranslator } from '@i18n/provider';
import reportBug from '../services/report-bug';
import { type FocusRequest, NO_FOCUS, RowControl } from './focus-request';
import type { Repositories } from './repositories-context';
import useListedRepositories from './use-listed-repositories';
import useRepositoryActions from './use-repository-actions';

const useRepositoriesValue = (): Repositories => {
  const i18n = useTranslator();

  const {
    model, loading, problem, drawn, aliveRef, read, redraw, setProblem,
  } = useListedRepositories();

  const [address, setAddress] = useState('');
  // WHY: the tick makes a repeated request for the same control a change, so it is focused again.
  const [focus, setFocus] = useState<FocusRequest>(NO_FOCUS);

  const focusOn = useCallback((at: string | null, control: RowControl | null) => {
    setFocus((was) => ({ address: at, control, tick: was.tick + 1 }));
  }, []);

  const clearAddress = useCallback(() => setAddress(''), []);

  const actions = useRepositoryActions({
    model, aliveRef, read, redraw, setProblem, focusOn, clearAddress,
  });

  const confirmRemove = useCallback((at: string) => {
    model.confirm(at);
    redraw();
    focusOn(at, RowControl.Keep);
  }, [model, redraw, focusOn]);

  const keep = useCallback((at: string) => {
    model.keep(at);
    redraw();
    focusOn(at, RowControl.Remove);
  }, [model, redraw, focusOn]);

  const reload = useCallback(() => {
    read().catch(reportBug);
  }, [read]);

  // WHY: the model changes in place; drawn counts its changes, so the value follows them.
  return useMemo(() => ({
    rows: model.rows,
    loading,
    error: problem?.say(i18n) ?? '',
    busy: model.busy,
    canAdd: model.canAdd,
    adding: model.busy && model.rows.every((row) => row.busy === null),
    addError: model.addError ?? '',
    address,
    setAddress,
    focus,
    ...actions,
    confirmRemove,
    keep,
    reload,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [model, drawn, loading, problem, i18n, address, focus, actions, confirmRemove, keep, reload]);
};

export default useRepositoriesValue;
