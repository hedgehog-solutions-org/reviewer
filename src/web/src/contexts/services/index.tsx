import { type ComponentChildren, createContext } from 'preact';
import { useContext, useMemo } from 'preact/hooks';
import AccountApi from '@api/account';
import AppApi from '@api/app';
import BooksApi from '@api/books';
import DiscussionApi from '@api/discussion';
import HistoryApi from '@api/history';
import { HttpClient } from '@api/http-client';
import RepositoriesApi from '@api/repositories';
import RepositoryMessagesApi from '@api/repository-messages';
import SearchApi from '@api/search';
import SyncApi from '@api/sync';
import UpdateApi from '@api/update';
import { DesktopBridge } from '@platform/desktop-bridge';

export interface Services {
  readonly app: AppApi;
  readonly books: BooksApi;
  readonly repositories: RepositoriesApi;
  readonly repositoryMessages: RepositoryMessagesApi;
  readonly account: AccountApi;
  readonly search: SearchApi;
  readonly sync: SyncApi;
  readonly history: HistoryApi;
  readonly discussion: DiscussionApi;
  readonly update: UpdateApi;
  readonly desktop: DesktopBridge;
}

const ServicesContext = createContext<Services | null>(null);

interface Props {
  http?: HttpClient | undefined;
  desktop?: DesktopBridge | undefined;
  children: ComponentChildren;
}

export const ServicesProvider = ({ http, desktop, children }: Props) => {
  const services = useMemo<Services>(() => {
    const client = http ?? new HttpClient();

    return {
      app: new AppApi(client),
      books: new BooksApi(client),
      repositories: new RepositoriesApi(client),
      repositoryMessages: new RepositoryMessagesApi(client),
      account: new AccountApi(client),
      search: new SearchApi(client),
      sync: new SyncApi(client),
      history: new HistoryApi(client),
      discussion: new DiscussionApi(client),
      update: new UpdateApi(client),
      desktop: desktop ?? new DesktopBridge(),
    };
  }, [http, desktop]);

  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
};

export const useServices = (): Services => {
  const services = useContext(ServicesContext);

  if (!services) {
    throw new Error('useServices needs a ServicesProvider above it');
  }

  return services;
};
