import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import CommitContext, {
  type Commit, type CommitOpen, CommitOpenContext,
} from './commit-context';
import useCommitValue from './use-commit-value';

export {
  CardAction, type Commit, CommitFocus, type CommitOpen, type CommitFocusRequest,
  type CommitListRow, type CommitSheet, RowPlace, type ShownInBook,
} from './commit-context';

export const CommitProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useCommitValue();

  return (
    <CommitContext.Provider value={value}>
      <CommitOpenContext.Provider value={value.open}>{children}</CommitOpenContext.Provider>
    </CommitContext.Provider>
  );
};

export const useCommit = (): Commit => {
  const value = useContext(CommitContext);

  if (!value) {
    throw new Error('useCommit needs a CommitProvider above it');
  }

  return value;
};

const NO_OPEN: CommitOpen = () => {};

export const useCommitOpen = (): CommitOpen => useContext(CommitOpenContext) ?? NO_OPEN;
