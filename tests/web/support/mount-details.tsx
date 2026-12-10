import type { ComponentChildren } from 'preact';
import { DetailsProvider, DetailsPurpose, useDetails } from '@contexts/details';
import { SyncProvider } from '@contexts/sync';
import type { BookDetails } from '@typings/details';
import type { SyncView } from '@typings/sync';
import { details } from './book-details';
import { getElement } from './elements';
import { type Route, ok } from './fake-http';
import mountReview from './mount-review';
import { LOCAL } from './sync-views';

export const READ = 'GET /api/books/a/details';
export const SAVE = 'PUT /api/books/a/details';

const Opener = () => {
  const { open } = useDetails();

  return (
    <>
      <button type="button" className="details-probe__open" onClick={() => open('a', DetailsPurpose.Edit)}>open</button>
      <button type="button" className="details-probe__publish" onClick={() => open('a', DetailsPurpose.Publishing)}>publish</button>
    </>
  );
};

export interface DetailsMount {
  readonly read?: BookDetails;
  readonly view?: SyncView;
  readonly routes?: Readonly<Record<string, Route>>;
  readonly opener?: string;
}

const mountDetails = async (form: ComponentChildren, options: DetailsMount = {}) => {
  const mounted = await mountReview(
    <SyncProvider>
      <DetailsProvider>
        <Opener />
        {form}
      </DetailsProvider>
    </SyncProvider>,
    {
      routes: {
        'GET /api/books/a/sync': ok(options.view ?? LOCAL),
        'GET /api/repositories': ok({ repositories: [] }),
        [READ]: ok(options.read ?? details()),
        ...options.routes,
      },
    },
  );

  await mounted.user.click(getElement(`.details-probe__${options.opener ?? 'open'}`));

  return mounted;
};

export default mountDetails;

export const dialog = () => getElement('.dialog.details');

export const sent = (http: { calls: readonly { method: string; path: string }[] }) => (
  http.calls.filter((call) => `${call.method} ${call.path}` === SAVE)
);
