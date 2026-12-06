import { useContext, useMemo } from 'preact/hooks';
import AppContext from './app-context';

export interface Desktop {
  readonly isDesktop: boolean;
}

const useDesktop = (): Desktop => {
  const app = useContext(AppContext);

  if (!app) {
    throw new Error('useDesktop needs an AppProvider above it');
  }

  const isDesktop = app.state.desktop;

  // WHY: the window api may appear after the first render, so only the server's word decides.
  return useMemo(() => ({ isDesktop }), [isDesktop]);
};

export default useDesktop;
