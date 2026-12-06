import { screen, waitFor } from '@testing-library/preact';
import { useEffect, useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import type { BookDetails, DetailsChange } from '@typings/details';
import {
  AuthorKey, DetailsField, PartDetail,
} from '@models/details/details-types';
import { useEditing } from '@contexts/editing';
import { SyncProvider } from '@contexts/sync';
import {
  DetailsOutcome, DetailsProvider, DetailsPurpose, fieldSlot, partSlot, useDetails,
} from '@contexts/details';
import { payload } from '../../support/books';
import { details, onDisk } from '../../support/book-details';
import deferred from '../../support/deferred';
import FakeHandle from '../../support/fake-handle';
import { type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { registers } from '../../support/registers';
import { press } from '../../support/review-probe';
import { LOCAL } from '../../support/sync-views';
import flush from '../../support/flush';

const READ = 'GET /api/books/a/details';
const SAVE = 'PUT /api/books/a/details';
const BOOK = 'GET /api/books/a';
const results: { outcome: string } = { outcome: '-' };

const Act = ({ name, run }: { name: string; run: () => unknown }) => (
  <button
    type="button"
    onClick={() => {
      run();
    }}
  >
    {name}
  </button>
);

const DetailsProbe = ({ handle }: { handle?: FakeHandle | undefined }) => {
  const flow = useDetails();
  const { register, locked } = useEditing();
  const [pending] = useState(handle);
  useEffect(() => (pending ? register(pending) : undefined), [pending, register]);
  const { form } = flow;

  const opening = (purpose: DetailsPurpose) => flow.open('a', purpose).then((outcome) => {
    results.outcome = outcome;
  });

  let state = 'closed';

  if (form) {
    state = form.loading ? 'loading' : 'open';
  }

  return (
    <div>
      <p>{`form: ${state}`}</p>
      <p>{`held: ${locked ? 'yes' : 'no'}`}</p>
      <p>{`title: ${form?.values.title ?? '-'}`}</p>
      <p>{`year from: ${form?.values.yearFrom ?? '-'}`}</p>
      <p>{`message: ${form?.message ?? '-'}${form?.notice ? ' (notice)' : ''}`}</p>
      <p>{`top: ${form?.top.join(' | ') ?? '-'}`}</p>
      <p>{`problems: ${JSON.stringify(form?.problems ?? {})}`}</p>
      <p>{`notes: ${JSON.stringify(form?.notes ?? {})}`}</p>
      <p>{`saving: ${form?.saving ? 'yes' : 'no'}`}</p>
      <p>{`outdated: ${form?.outdated ? 'yes' : 'no'}`}</p>
      <p>{`asking: ${form?.asking ? 'yes' : 'no'}`}</p>
      <p>{`authors: ${form?.authors.map((author) => author.name).join(', ') ?? '-'}`}</p>
      <p>{`focus: ${form?.focus.target ?? '-'}`}</p>
      <Act name="open" run={() => opening(DetailsPurpose.Edit)} />
      <Act name="open publishing" run={() => opening(DetailsPurpose.Publishing)} />
      <Act name="edit" run={() => flow.edit()} />
      <Act name="title Нова" run={() => flow.setField(DetailsField.Title, 'Нова')} />
      <Act name="title empty" run={() => flow.setField(DetailsField.Title, '')} />
      <Act name="place empty" run={() => flow.setField(DetailsField.Place, '')} />
      <Act name="year from abc" run={() => flow.setField(DetailsField.YearFrom, 'abc')} />
      <Act name="file 165" run={() => flow.setField(DetailsField.File, '165')} />
      <Act name="first author nameless" run={() => flow.setAuthor(0, AuthorKey.Name, '')} />
      <Act name="births title" run={() => flow.setPart('births', PartDetail.Title, 'Хрещення')} />
      <Act name="remove first author" run={() => flow.removeAuthor(0)} />
      <Act name="save" run={() => flow.save()} />
      <Act name="reload" run={() => flow.reload()} />
      <Act name="cancel" run={() => flow.cancel()} />
      <Act name="keep editing" run={() => flow.keepEditing()} />
      <Act name="discard" run={() => flow.discard()} />
      <Act
        name="cancel and open again"
        run={() => {
          flow.cancel();

          return opening(DetailsPurpose.Edit);
        }}
      />
    </div>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}, handle?: FakeHandle) => mountReview(
  <SyncProvider><DetailsProvider><DetailsProbe handle={handle} /></DetailsProvider></SyncProvider>,
  {
    book: registers(),
    routes: {
      'GET /api/books/a/sync': ok(LOCAL),
      'GET /api/repositories': ok({ repositories: [] }),
      [READ]: ok(details()),
      ...routes,
    },
  },
);

const asked = (http: { calls: readonly { method: string; path: string }[] }) => (
  http.calls.map((call) => `${call.method} ${call.path}`)
);

const count = (http: { calls: readonly { method: string; path: string }[] }, call: string) => (
  asked(http).filter((each) => each === call).length
);

const sent = (http: { calls: readonly { method: string; path: string; body: unknown }[] }) => (
  http.calls.filter((call) => `${call.method} ${call.path}` === SAVE).map((call) => call.body)
);

const refused = (status: number, more: object): RawAnswer => ({ status, payload: more });

const opened = async (routes: Readonly<Record<string, Route>> = {}, name = 'open') => {
  const mounted = await mount(routes);
  press(name);
  await screen.findByText('form: open');

  return mounted;
};

const problemsShown = () => JSON.parse(
  screen.getByText(/^problems: /).textContent?.slice('problems: '.length) ?? '{}',
) as Record<string, string[]>;

const notesShown = () => JSON.parse(
  screen.getByText(/^notes: /).textContent?.slice('notes: '.length) ?? '{}',
) as Record<string, string>;

describe('the book-details context', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    results.outcome = '-';
  });

  describe('opening the form', () => {
    it('shows the book\'s details as the server reads them', async () => {
      const { http } = await opened();
      expect(asked(http)).toContain(READ);
      expect(screen.getByText('title: Тестова книга')).toBeInTheDocument();
    });

    it('says Loading while the details are being read', async () => {
      const late = deferred<RawAnswer>();
      await mount({ [READ]: () => late.promise });
      press('open');
      expect(await screen.findByText('form: loading')).toBeInTheDocument();
      late.resolve(ok(details()));
      expect(await screen.findByText('form: open')).toBeInTheDocument();
    });

    it('puts the focus on the title once the details are read', async () => {
      await opened();
      expect(screen.getByText('focus: title')).toBeInTheDocument();
    });

    it('says why the details could not be read', async () => {
      await opened({ [READ]: refused(404, { error: 'no such book' }) });
      expect(screen.getByText('message: The book’s details could not be read: no such book')).toBeInTheDocument();
    });

    it('says the app is not responding when the details are not answered', async () => {
      await opened({ [READ]: new Error('down') });
      expect(screen.getByText(/^message: Reviewer is not responding/)).toBeInTheDocument();
    });

    it('says, as a notice, what the validator finds in the book already', async () => {
      await opened({ [READ]: ok(details({ problems: ['record r9: name missing'] })) });
      expect(screen.getByText('message: The validator finds these in the book already; they do not stop a save: record r9: name missing (notice)')).toBeInTheDocument();
    });

    it('is opened once: a second opening while it is open is cancelled at once', async () => {
      await opened();
      press('open');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Cancelled));
      expect(screen.getByText('form: open')).toBeInTheDocument();
    });

    it('a form opened right after one closed keeps its session', async () => {
      await opened();
      press('cancel and open again');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Cancelled));
      await screen.findByText('form: open');
      press('title Нова');
      expect(await screen.findByText('title: Нова')).toBeInTheDocument();
    });

    it('drops details read for a form already closed', async () => {
      const late = deferred<RawAnswer>();
      await mount({ [READ]: () => late.promise });
      press('open');
      await screen.findByText('form: loading');
      press('cancel');
      await screen.findByText('form: closed');
      late.resolve(ok(details()));
      await flush();
      expect(screen.getByText('form: closed')).toBeInTheDocument();
    });
  });

  describe('what the form says of the values', () => {
    it('says a problem beside its field once that field is typed into', async () => {
      await opened();
      press('title empty');
      expect(await screen.findByText('problems: {"field:title":["Required"]}')).toBeInTheDocument();
    });

    it('says no problem of a field not typed into until Save is pressed', async () => {
      await opened({ [READ]: ok(onDisk({ place: '' }, { version: 'v1' })) });
      press('title Нова');
      expect(problemsShown()).toEqual({});
      press('save');
      await waitFor(() => expect(problemsShown()).toEqual({ [fieldSlot(DetailsField.Place)]: ['Required'] }));
    });

    it('sends nothing while the form knows of a problem, and says what to correct', async () => {
      const { http } = await opened();
      press('place empty');
      press('save');
      expect(await screen.findByText('message: Not saved: correct what is marked.')).toBeInTheDocument();
      expect(screen.getByText('focus: problem')).toBeInTheDocument();
      expect(sent(http)).toEqual([]);
    });

    it('a year that is not a whole number cannot be saved', async () => {
      const { http } = await opened();
      press('year from abc');
      press('save');
      await waitFor(() => expect(problemsShown()[fieldSlot(DetailsField.YearFrom)]).toEqual(['A year, as a whole number']));
      expect(sent(http)).toEqual([]);
    });
  });

  describe('saving', () => {
    it('sends the details with the version read and ends the form as saved', async () => {
      const { http } = await opened({ [SAVE]: ok({ version: 'v2' }) });
      press('title Нова');
      press('save');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Saved));
      const [body] = sent(http) as DetailsChange[];
      expect(body?.version).toBe('v1');
      expect(body?.header.title).toBe('Нова');
    });

    it('the book is read again after a save', async () => {
      const { http } = await opened({ [SAVE]: ok({ version: 'v2' }) });
      expect(count(http, BOOK)).toBe(1);
      press('title Нова');
      press('save');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Saved));
      expect(count(http, BOOK)).toBe(2);
      expect(asked(http).lastIndexOf(BOOK)).toBeGreaterThan(asked(http).indexOf(SAVE));
    });

    it('what the bar counts is asked again once the saved book is read again', async () => {
      const { http } = await opened({ [SAVE]: ok({ version: 'v2' }) });
      press('title Нова');
      press('save');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Saved));
      await waitFor(() => expect(count(http, 'GET /api/books/a/sync')).toBe(2));
    });

    it('ends as cancelled when the book saved cannot be read again', async () => {
      let reads = 0;

      await opened({
        [SAVE]: ok({ version: 'v2' }),
        [BOOK]: () => {
          reads += 1;

          return reads === 1 ? ok(payload(registers())) : refused(404, { error: 'gone' });
        },
      });

      press('title Нова');
      press('save');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Cancelled));
    });

    it('nothing can be changed or cancelled while the details are being saved', async () => {
      const late = deferred<RawAnswer>();
      await opened({ [SAVE]: () => late.promise });
      press('title Нова');
      press('save');
      expect(await screen.findByText('saving: yes')).toBeInTheDocument();
      press('title empty');
      press('cancel');
      expect(screen.getByText('title: Нова')).toBeInTheDocument();
      expect(screen.getByText('asking: no')).toBeInTheDocument();
      late.resolve(ok({ version: 'v2' }));
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Saved));
    });

    it('a save not answered says so and keeps the form', async () => {
      await opened({ [SAVE]: new Error('down') });
      press('title Нова');
      press('save');
      expect(await screen.findByText(/^message: Reviewer is not responding/)).toBeInTheDocument();
      expect(screen.getByText('saving: no')).toBeInTheDocument();
      expect(screen.getByText('form: open')).toBeInTheDocument();
    });

    it('a bug while saving leaves the form usable', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      await opened({
        [SAVE]: () => {
          throw new Error('bug');
        },
      });

      press('title Нова');
      press('save');
      await waitFor(() => expect(error).toHaveBeenCalled());
      expect(screen.getByText('saving: no')).toBeInTheDocument();
    });

    it('says a refusal of another kind at the top, as not saved, with why', async () => {
      await opened({ [SAVE]: refused(422, { error: 'disk full' }) });
      press('title Нова');
      press('save');
      expect(await screen.findByText('message: Not saved: disk full')).toBeInTheDocument();
    });

    it('says each line the validator refuses beside what it names, the rest at the top', async () => {
      await opened({
        [SAVE]: refused(422, {
          error: 'invalid', problems: ['title: too short', 'part \'births\': odd', 'something else'],
        }),
      });

      press('title Нова');
      press('save');
      expect(await screen.findByText('message: Not saved: the book would not pass the validator.')).toBeInTheDocument();

      expect(problemsShown()).toEqual({
        [fieldSlot(DetailsField.Title)]: ['title: too short'],
        [partSlot('births')]: ['part \'births\': odd'],
      });

      expect(screen.getByText('top: something else')).toBeInTheDocument();
    });

    it('takes away what the refusal said of a field once it is typed into', async () => {
      await opened({ [SAVE]: refused(422, { error: 'invalid', problems: ['title: too short'] }) });
      press('title Нова');
      press('save');
      await screen.findByText('message: Not saved: the book would not pass the validator.');
      press('births title');
      expect(problemsShown()).toEqual({ [fieldSlot(DetailsField.Title)]: ['title: too short'] });
      press('title Нова');
      await waitFor(() => expect(problemsShown()).toEqual({}));
    });
  });

  describe('a file changed on disk meanwhile', () => {
    const conflict = refused(409, { error: 'book file changed on disk' });

    it('offers only Reload', async () => {
      const { http } = await opened({ [SAVE]: conflict });
      press('title Нова');
      press('save');
      expect(await screen.findByText(/^message: Not saved: the file was changed on disk/)).toBeInTheDocument();
      expect(screen.getByText('outdated: yes')).toBeInTheDocument();
      expect(screen.getByText('focus: reload')).toBeInTheDocument();
      press('save');
      await flush();
      expect(sent(http)).toHaveLength(1);
    });

    it('the book is read again when the form closes, even unsaved', async () => {
      const { http } = await opened({ [SAVE]: conflict });
      press('title Нова');
      press('save');
      await screen.findByText('outdated: yes');
      press('cancel');
      press('discard');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Cancelled));
      expect(count(http, BOOK)).toBe(2);
    });

    it('Reload keeps what was typed over what the file has now', async () => {
      let reads = 0;

      await opened({
        [SAVE]: conflict,
        [READ]: () => {
          reads += 1;

          return ok(reads === 1 ? details() : onDisk({ title: 'Інша', place: 'Кам’янка' }));
        },
      });

      press('title Нова');
      press('save');
      await screen.findByText('outdated: yes');
      press('reload');
      expect(await screen.findByText('message: Reloaded: what you typed is kept on top of what the file has now. Check what is marked, then save. (notice)')).toBeInTheDocument();
      expect(screen.getByText('title: Нова')).toBeInTheDocument();
      expect(screen.getByText('outdated: no')).toBeInTheDocument();
      expect(notesShown()).toEqual({ [fieldSlot(DetailsField.Title)]: 'Changed on disk too: the file has “Інша”' });
    });

    it('Reload says when the authors changed on disk too, and keeps them as typed', async () => {
      let reads = 0;

      await opened({
        [SAVE]: conflict,
        [READ]: () => {
          reads += 1;

          return ok(reads === 1 ? details() : onDisk({
            authors: [{ name: 'Olena Example', email: 'olena@example.org', url: 'https://o.example.org' },
              { name: 'Bohdan', email: 'bohdan@example.org' }],
          }));
        },
      });

      press('remove first author');
      press('save');
      await screen.findByText('outdated: yes');
      press('reload');
      expect(await screen.findByText(/^top: .*The authors were changed on disk too/)).toBeInTheDocument();
    });

    it('Reload says which parts typed into are no longer in the file', async () => {
      let reads = 0;
      const without: BookDetails = { ...details(), parts: details().parts.slice(1), version: 'v2' };

      await opened({
        [SAVE]: conflict,
        [READ]: () => {
          reads += 1;

          return ok(reads === 1 ? details() : without);
        },
      });

      press('births title');
      press('save');
      await screen.findByText('outdated: yes');
      press('reload');
      expect(await screen.findByText('top: No longer in the file, so what you typed for them is not kept: Хрещення')).toBeInTheDocument();
    });
  });

  describe('leaving the form', () => {
    it('closes at once, as cancelled, when nothing was changed', async () => {
      const { http } = await opened();
      press('cancel');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Cancelled));
      expect(count(http, BOOK)).toBe(1);
    });

    it('asks first when something was changed', async () => {
      await opened();
      press('title Нова');
      press('cancel');
      expect(await screen.findByText('asking: yes')).toBeInTheDocument();
      expect(screen.getByText('focus: keep')).toBeInTheDocument();
      expect(screen.getByText('form: open')).toBeInTheDocument();
    });

    it('asked again whether to leave, it keeps editing with the focus back where it was', async () => {
      await opened();
      press('title Нова');
      press('cancel');
      await screen.findByText('asking: yes');
      press('cancel');
      expect(await screen.findByText('asking: no')).toBeInTheDocument();
      expect(screen.getByText('focus: back')).toBeInTheDocument();
      expect(screen.getByText('form: open')).toBeInTheDocument();
    });

    it('told to keep editing, it keeps editing', async () => {
      await opened();
      press('title Нова');
      press('cancel');
      await screen.findByText('asking: yes');
      press('keep editing');
      expect(await screen.findByText('asking: no')).toBeInTheDocument();
      expect(screen.getByText('form: open')).toBeInTheDocument();
    });

    it('discards the changes when told to, as cancelled', async () => {
      const { http } = await opened();
      press('title Нова');
      press('cancel');
      await screen.findByText('asking: yes');
      press('discard');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Cancelled));
      expect(sent(http)).toEqual([]);
    });

    it('publishing with changes saves them first and goes on as Saved', async () => {
      const { http } = await opened({ [SAVE]: ok({ version: 'v2' }) }, 'open publishing');
      press('title Нова');
      press('save');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Saved));
      expect(sent(http)).toHaveLength(1);
    });

    it('publishing with nothing changed continues without saving', async () => {
      const { http } = await opened({}, 'open publishing');
      press('save');
      await waitFor(() => expect(results.outcome).toBe(DetailsOutcome.Unchanged));
      expect(sent(http)).toEqual([]);
      expect(count(http, BOOK)).toBe(1);
    });

    it('editing with nothing changed: Save does nothing', async () => {
      const { http } = await opened();
      press('save');
      await flush();
      expect(screen.getByText('form: open')).toBeInTheDocument();
      expect(sent(http)).toEqual([]);
    });
  });

  describe('the authors', () => {
    it('removing an author forgets what was said of the authors by place', async () => {
      await opened();
      press('first author nameless');
      expect(await screen.findByText('problems: {"author:0:name":["The author’s name is needed"]}')).toBeInTheDocument();
      press('remove first author');
      expect(await screen.findByText('authors: Bohdan')).toBeInTheDocument();
      expect(problemsShown()).toEqual({});
      expect(screen.getByText('focus: add-author')).toBeInTheDocument();
    });
  });

  describe('editing from the panel', () => {
    it('opens the form once the value being edited is saved, with the transcript held', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');
      const { http } = await mount({ 'PUT /api/books/a': ok({ version: 'v2' }) }, handle);
      press('edit');
      await screen.findByText('form: open');
      expect(screen.getByText('held: yes')).toBeInTheDocument();
      expect(asked(http).indexOf('PUT /api/books/a')).toBeLessThan(asked(http).indexOf(READ));
      press('cancel');
      expect(await screen.findByText('held: no')).toBeInTheDocument();
    });

    it('opens no form when the value being edited cannot be saved', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');
      const { http } = await mount({ 'PUT /api/books/a': refused(422, { error: 'Not allowed' }) }, handle);
      press('edit');
      await screen.findByText(/^notice: Not saved: Not allowed/);
      expect(screen.getByText('form: closed')).toBeInTheDocument();
      expect(asked(http)).not.toContain(READ);
    });
  });
});
