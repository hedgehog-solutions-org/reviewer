import { act, fireEvent, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { expect } from 'vitest';
import type { RawAnswer } from '@api/answer';
import { DetailsProvider, useDetails } from '@contexts/details';
import { PublishProvider } from '@contexts/publish';
import { SyncProvider, useSync } from '@contexts/sync';
import type { BookSummary, Repository } from '@typings/repository';
import { details } from './book-details';
import { getElement } from './elements';
import { type Route, ok } from './fake-http';
import mountReview from './mount-review';
import { LOCAL, linked } from './sync-views';

export const FIRST: Repository = {
  address: 'https://ged.example.org', name: 'Example Repository', builtIn: true, account: null, protocol: null,
};
export const SECOND: Repository = {
  address: 'https://other.example.org', name: 'Other', builtIn: false, account: null, protocol: null,
};
export const DUPLICATES = (repository: Repository = FIRST) => (
  `GET /api/books/a/duplicates?repository=${encodeURIComponent(repository.address)}`
);
export const PUBLISH = 'POST /api/books/a/publish';
export const ADOPT = 'POST /api/books/a/publish/adopt';
export const SIGN_IN_CODE = 'POST /api/repositories/code';
export const SIGN_IN = 'POST /api/repositories/session';
export const PUBLISHED = ok(linked({ published: { id: 'b1', finished: true } }));
export const NONE_THERE = ok({ books: [] });
export const refused = (code: string, error: string, more: object = {}): RawAnswer => ({
  status: 422, payload: { code, error, ...more },
});

export const candidate = (id: string): BookSummary => ({
  id,
  title: `Book ${id}`,
  revision: 1,
  records: 2,
  accepted: 0,
  descriptionReview: 'waiting',
  uploader: 'Olena',
  updatedAt: '',
});

const SYNC_HERE = 'sync: here';
const DETAILS_READY = 'details: ready';

const Starter = () => {
  const { publish, view } = useSync();
  const { form, save, cancel } = useDetails();

  return (
    <div>
      <p className="publish-probe__sync">{`sync: ${view ? 'here' : '-'}`}</p>
      <p className="publish-probe__details">{`details: ${form?.ready ? 'ready' : '-'}`}</p>
      <button type="button" className="publish-probe__start" onClick={publish}>start publishing</button>
      <button type="button" className="publish-probe__continue" onClick={save}>continue details</button>
      <button type="button" className="publish-probe__turn-down" onClick={cancel}>turn details down</button>
    </div>
  );
};

export interface PublishMount {
  readonly repositories?: readonly Repository[];
  readonly routes?: Readonly<Record<string, Route>>;
}

export const mountPublish = async (ui: ComponentChildren, options: PublishMount = {}) => {
  const mounted = await mountReview(
    <SyncProvider>
      <DetailsProvider>
        <PublishProvider>
          <Starter />
          {ui}
        </PublishProvider>
      </DetailsProvider>
    </SyncProvider>,
    {
      routes: {
        'GET /api/books/a/sync': ok(LOCAL),
        'GET /api/repositories': ok({ repositories: options.repositories ?? [FIRST] }),
        'GET /api/books/a/details': ok(details()),
        [DUPLICATES(FIRST)]: NONE_THERE,
        [DUPLICATES(SECOND)]: NONE_THERE,
        ...options.routes,
      },
    },
  );

  await waitFor(() => expect(getElement('.publish-probe__sync').textContent).toBe(SYNC_HERE));

  return mounted;
};

export const startPublishing = async () => {
  fireEvent.click(getElement('.publish-probe__start'));
  await waitFor(() => expect(getElement('.publish-probe__details').textContent).toBe(DETAILS_READY));
};

export const passDetails = async () => {
  await startPublishing();
  fireEvent.click(getElement('.publish-probe__continue'));
  await act(async () => {});
};

export const sent = (
  http: { calls: readonly { method: string; path: string; body: unknown }[] },
  call: string,
) => http.calls.filter((each) => `${each.method} ${each.path}` === call).map((each) => each.body);
