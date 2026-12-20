import type { ComponentChildren } from 'preact';
import type { HttpClient } from '@api/http-client';
import type { AppState } from '@typings/app';
import { AppProvider, Page, useApp } from '@contexts/app';
import { RepositoryMessagesProvider } from '@contexts/repository-messages';
import { SignInProvider } from '@contexts/sign-in';
import ImportantMessages from '@components/important-messages';
import RepositoryMessagesDialog from '@components/repository-messages-dialog';
import { UpdateProvider } from '@contexts/update';
import Tooltip from '@components/tooltip';
import useLetterKeys from '@hooks/use-letter-keys';
import { ServicesProvider } from '@contexts/services';
import { I18nProvider } from '@i18n/provider';
import HomePage from '@pages/home';
import ReviewPage from '@pages/review';
import type { DesktopBridge } from '@platform/desktop-bridge';
import RepositoryNames from './repository-names';
import SignInQuestion from './sign-in-question';
import DesktopWindow from './window';

interface ProvidersProps {
  http?: HttpClient | undefined;
  desktop?: DesktopBridge | undefined;
  state?: AppState | undefined;
  children: ComponentChildren;
}

const Localized = ({ children }: { children: ComponentChildren }) => {
  const { state } = useApp();

  return <I18nProvider language={state.language}>{children}</I18nProvider>;
};

export const AppProviders = ({
  http, desktop, state, children,
}: ProvidersProps) => (
  <ServicesProvider http={http} desktop={desktop}>
    <AppProvider state={state}>
      <Localized>
        <UpdateProvider>
          <RepositoryMessagesProvider>
            <SignInProvider>
              <RepositoryNames />
              {children}
              <SignInQuestion />
              <RepositoryMessagesDialog />
              <ImportantMessages />
            </SignInProvider>
          </RepositoryMessagesProvider>
        </UpdateProvider>
      </Localized>
    </AppProvider>
  </ServicesProvider>
);

export const Screen = () => {
  const { page } = useApp();

  return (
    <>
      <DesktopWindow />
      {page === Page.Review ? <ReviewPage /> : <HomePage />}
    </>
  );
};

// WHY: first, so its keys are heard before any dialog's: Escape over a tip takes only the tip.
const App = () => {
  useLetterKeys();

  return (
    <AppProviders>
      <Tooltip />
      <Screen />
    </AppProviders>
  );
};

export default App;
