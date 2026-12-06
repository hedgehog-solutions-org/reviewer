import Theme from '@domain/app';
import type { AppState } from '@typings/app';

export const atHome = (more: Partial<AppState> = {}): AppState => ({
  folder: null,
  name: null,
  position: null,
  theme: Theme.System,
  language: 'en',
  split: 50,
  version: '1.2.3',
  spec: '1.0',
  desktop: true,
  recent: [],
  ...more,
});

export const reviewing = (more: Partial<AppState> = {}): AppState => atHome({
  folder: '/books/1946',
  name: '1946',
  recent: [{ path: '/books/1946', name: '1946', exists: true }],
  ...more,
});
