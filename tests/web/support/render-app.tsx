import { render } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import type { ComponentChildren } from 'preact';
import type { HttpClient } from '@api/http-client';
import { AppProviders } from '@app';
import type { AppState } from '@typings/app';
import { DesktopBridge, type WindowApi } from '@platform/desktop-bridge';
import fakeHttp from './fake-http';

type StateOptions = { state: AppState; language?: string } | { state?: never; language?: never };

export type RenderAppOptions = StateOptions & {
  http?: HttpClient;
  desktop?: Partial<WindowApi>;
};

const fakeWindow = (desktop: Partial<WindowApi> | undefined): Window => {
  if (!desktop) {
    return {} as Window;
  }

  const api: WindowApi = {
    pick_folder: async () => null,
    set_mode: async () => {},
    close_pending: async () => {},
    close_now: async () => {},
    open_url: async () => {},
    restart: async () => false,
    ...desktop,
  };

  return { pywebview: { api } } as unknown as Window;
};

const renderApp = (ui: ComponentChildren, options: RenderAppOptions = {}) => {
  const host = fakeWindow(options.desktop);
  const { http = fakeHttp({}), state, language } = options;
  const user = userEvent.setup();

  const result = render(
    <AppProviders
      http={http}
      desktop={new DesktopBridge(host)}
      state={state && { ...state, language: language ?? state.language }}
    >
      {ui}
    </AppProviders>,
  );

  return { ...result, user, host };
};

export default renderApp;
