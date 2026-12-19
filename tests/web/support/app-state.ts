import Theme from '@domain/app';
import type { AppState } from '@typings/app';

export const appState = (more: Partial<AppState> = {}): AppState => ({
  folder: null,
  name: null,
  position: null,
  theme: Theme.System,
  language: 'en',
  split: 50,
  identity: { name: '', email: '' },
  version: '1.2.3',
  spec: '1.0',
  desktop: true,
  updates: false,
  recent: [],
  ...more,
});

export const reviewingAppState = (more: Partial<AppState> = {}): AppState => appState({
  folder: '/books/1946',
  name: '1946',
  recent: [{ path: '/books/1946', name: '1946', exists: true }],
  ...more,
});
