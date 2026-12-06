import type { AppState } from '@typings/app';

export enum Page {
  Home = 'home',
  Review = 'review',
}

export const pageOf = (state: AppState): Page => (state.folder ? Page.Review : Page.Home);
