import { type ComponentChildren, createContext } from 'preact';
import { useContext } from 'preact/hooks';
import IssuesContext, { type Issues } from './issues-context';
import useIssuesValue from './use-issues-value';

export type { FocusRequest, Issues } from './issues-context';

// WHY: the count alone, so what shows it is not drawn again each time the caret moves.
const IssueCountContext = createContext(0);

export const IssuesProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useIssuesValue();

  return (
    <IssuesContext.Provider value={value}>
      <IssueCountContext.Provider value={value.total}>{children}</IssueCountContext.Provider>
    </IssuesContext.Provider>
  );
};

export const useIssues = (): Issues => {
  const value = useContext(IssuesContext);

  if (!value) {
    throw new Error('useIssues needs an IssuesProvider above it');
  }

  return value;
};

export const useIssueCount = (): number => useContext(IssueCountContext);
