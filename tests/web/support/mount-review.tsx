import { screen } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { EditingProvider } from '@contexts/editing';
import type { AppState } from '@typings/app';
import type { Book } from '@typings/book';
import { reviewing } from './app-state';
import { entry, onePart, payload } from './books';
import fakeHttp, { type Route, ok } from './fake-http';
import { registers } from './registers';
import renderApp from './render-app';
import { ReviewProbe, ReviewProviders } from './review-probe';

export interface MountOptions {
  readonly routes?: Readonly<Record<string, Route>>;
  readonly book?: Book;
  readonly done?: readonly string[];
  readonly state?: AppState;
  readonly opened?: string;
  readonly ownEditing?: boolean;
}

const mountReview = async (ui: ComponentChildren, options: MountOptions = {}) => {
  const { book = registers(), done = [], state = reviewing() } = options;

  const http = fakeHttp({
    'GET /api/books': ok([entry('a'), entry('b')]),
    'GET /api/books/a': ok(payload(book, { done })),
    'GET /api/books/b': ok(payload(onePart())),
    ...options.routes,
  });

  const rendered = renderApp(
    <ReviewProviders>
      {options.ownEditing ? ui : <EditingProvider>{ui}</EditingProvider>}
      <ReviewProbe />
    </ReviewProviders>,
    { http, state },
  );

  await screen.findByText(options.opened ?? 'book: a at 0');

  return { http, ...rendered };
};

export default mountReview;
