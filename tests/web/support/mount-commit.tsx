import { waitFor } from '@testing-library/preact';
import { expect } from 'vitest';
import type { ComponentChildren } from 'preact';
import { CommitProvider, useCommit } from '@contexts/commit';
import { DetailsProvider } from '@contexts/details';
import { SyncProvider, useSync } from '@contexts/sync';
import type { SyncView } from '@typings/sync';
import { details } from './book-details';
import { findElement, getElement } from './elements';
import { type Call, type Route, ok } from './fake-http';
import mountReview from './mount-review';
import { press } from './review-probe';

export const SYNC = 'GET /api/books/a/sync';
const VIEW_HERE = 'sync view: here';
const COMMIT_READ = 'commit read: yes';
export const CHECK = 'POST /api/books/a/sync/check';

const Opener = () => {
  const { open, sheet } = useCommit();
  const { recheck, view } = useSync();

  return (
    <>
      <p className="commit-probe__view">{`sync view: ${view ? 'here' : '-'}`}</p>
      <p className="commit-probe__read">{`commit read: ${sheet?.loaded ? 'yes' : 'no'}`}</p>
      <button type="button" onClick={recheck}>recheck</button>
      <button type="button" onClick={() => open()}>open commit</button>
      <button type="button" onClick={() => open({ record: 'r2' })}>open at r2</button>
      <button type="button" onClick={() => open({ record: 'r1' })}>open at r1</button>
    </>
  );
};

export const mountCommit = async (
  dialog: ComponentChildren,
  view: SyncView,
  routes: Readonly<Record<string, Route>> = {},
) => mountReview(
  <SyncProvider>
    <DetailsProvider>
      <CommitProvider>
        <Opener />
        {dialog}
      </CommitProvider>
    </DetailsProvider>
  </SyncProvider>,
  {
    routes: {
      [SYNC]: ok(view),
      [CHECK]: ok(view),
      'GET /api/repositories': ok({ repositories: [] }),
      'GET /api/books/a/details': ok(details()),
      ...routes,
    },
  },
);

export const openCommit = async (opener = 'open commit') => {
  await waitFor(() => expect(getElement('.commit-probe__view').textContent).toBe(VIEW_HERE));
  press(opener);
  await findElement('.dialog.commit');
  await waitFor(() => expect(getElement('.commit-probe__read').textContent).toBe(COMMIT_READ));
};

export const sentTo = (http: { calls: readonly Call[] }, call: string) => http.calls
  .filter((each) => `${each.method} ${each.path}` === call)
  .map((each) => each.body);
