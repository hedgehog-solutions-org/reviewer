import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import HistoryContext, {
  type History, type HistoryOpen, HistoryOpenContext,
} from './history-context';
import useHistoryValue from './use-history-value';

export {
  type History, type HistoryOpen, type HistorySheet, HistoryStatus,
} from './history-context';

export const HistoryProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useHistoryValue();

  return (
    <HistoryContext.Provider value={value}>
      <HistoryOpenContext.Provider value={value.open}>{children}</HistoryOpenContext.Provider>
    </HistoryContext.Provider>
  );
};

export const useHistory = (): History => {
  const value = useContext(HistoryContext);

  if (!value) {
    throw new Error('useHistory needs a HistoryProvider above it');
  }

  return value;
};

const NO_OPEN: HistoryOpen = () => {};

export const useHistoryOpen = (): HistoryOpen => useContext(HistoryOpenContext) ?? NO_OPEN;
