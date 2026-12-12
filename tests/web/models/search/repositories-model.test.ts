import { describe, expect, it } from 'vitest';

import { Answer } from '@api/answer';
import type { Repository, RepositoryList } from '@typings/repository';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import Messages from '@models/messages';
import RepositoriesModel, { RepositoryAction } from '@models/search/repositories-model';
import answerOf from '../../support/answer-of';
import { t } from '../../support/words';
import { tu } from '../../support/ukrainian-words';

const i18n = new Translator();

const ALREADY_LISTED = 'that repository is already in the list';
const HTTPS_ONLY = "A repository's address starts with https://.";
const NOT_A_REPOSITORY = 'this address does not answer as a repository';
const UNREACHABLE = 'the repository cannot be reached';
const SESSION_KEPT = 'the session could not be removed from this computer';

const BUILT_IN: Repository = {
  address: 'https://ged.hedgehogsolutions.org',
  name: 'Hedgehog Solutions Repository',
  builtIn: true,
  account: null,
  protocol: '1.0',
};

const OTHER: Repository = {
  address: 'https://ged.example.org',
  name: 'Домоткань transcripts',
  builtIn: false,
  account: { id: 'a1', name: 'Olena', role: 'moderator' },
  protocol: '1.1',
};

const list = (...repositories: Repository[]): RepositoryList => ({ repositories });

const model = (...repositories: Repository[]): RepositoriesModel => {
  const made = new RepositoriesModel(i18n);
  made.take(list(...repositories));

  return made;
};

describe('RepositoriesModel', () => {
  it('a repository has rules to link to when it speaks 1.1, and not when it speaks 1.0 or is not known yet', () => {
    const { rows } = model(BUILT_IN, OTHER, { ...OTHER, address: 'https://x.example.org', protocol: null });

    expect(rows.map((row) => row.hasRules)).toEqual([false, true, false]);
  });

  it('every repository is listed with its name, address and who is signed in', () => {
    const { rows } = model(BUILT_IN, OTHER);

    expect(rows.map((row) => [row.name, row.address, row.builtIn, row.removable])).toEqual([
      ['Hedgehog Solutions Repository', 'https://ged.hedgehogsolutions.org', true, false],
      ['Домоткань transcripts', 'https://ged.example.org', false, true],
    ]);

    expect(rows.map((row) => [row.signedIn, row.account])).toEqual([
      [false, null],
      [true, t('repositorySignedIn', { name: 'Olena', role: t('roleModerator') })],
    ]);
  });

  it('a known role is translated and an unknown one is shown as it comes', () => {
    const role = (value: string): string | null => model({
      ...OTHER, account: { id: 'a1', name: 'Olena', role: value },
    }).rows[0]?.account ?? null;

    const signedAs = (words: string) => t('repositorySignedIn', { name: 'Olena', role: words });

    expect(role('contributor')).toBe(signedAs(t('roleContributor')));
    expect(role('admin')).toBe(signedAs(t('roleAdmin')));
    expect(role('archivist')).toBe(signedAs('archivist'));
  });

  it('only one request runs at a time, and the row asking is busy', () => {
    const repositories = model(BUILT_IN, OTHER);
    expect(repositories.begin(RepositoryAction.SignOut, OTHER.address)).toBe(true);
    expect(repositories.begin(RepositoryAction.Add, null)).toBe(false);
    expect(repositories.begin(RepositoryAction.SignOut, OTHER.address)).toBe(false);
    expect(repositories.busy).toBe(true);
    expect(repositories.rows.map((row) => row.busy)).toEqual([null, RepositoryAction.SignOut]);
    repositories.end();
    expect(repositories.busy).toBe(false);
    expect(repositories.rows.map((row) => row.busy)).toEqual([null, null]);
  });

  it('Remove asks for confirmation inside the row first, and Keep takes it back', () => {
    const repositories = model(BUILT_IN, OTHER);
    repositories.confirm(BUILT_IN.address);
    repositories.confirm(OTHER.address);
    expect(repositories.rows.map((row) => row.confirming)).toEqual([false, true]);
    repositories.keep(OTHER.address);
    expect(repositories.rows.map((row) => row.confirming)).toEqual([false, false]);
  });

  it('a repository just added is marked, so its name can be checked against the address typed', () => {
    const repositories = model(BUILT_IN);
    repositories.added(list(BUILT_IN, OTHER));
    expect(repositories.rows.map((row) => row.added)).toEqual([false, true]);
    repositories.take(list(BUILT_IN, OTHER));
    expect(repositories.rows.map((row) => row.added)).toEqual([false, true]);
  });

  it('a refusal to add is said in words and goes at the next try', () => {
    const repositories = model(BUILT_IN);

    const said = (answer: Answer<unknown> | null): string | null => {
      repositories.begin(RepositoryAction.Add, null);
      repositories.fail(null, answer);
      repositories.end();

      return repositories.addError;
    };

    expect(said(answerOf(400, { error: ALREADY_LISTED })))
      .toBe(Messages.asSentence(ALREADY_LISTED));

    expect(said(answerOf(400, { error: HTTPS_ONLY }))).toBe(HTTPS_ONLY);

    expect(said(answerOf(502, { error: NOT_A_REPOSITORY })))
      .toBe(Messages.asSentence(NOT_A_REPOSITORY));

    expect(said(answerOf(502, { error: UNREACHABLE }))).toBe(Messages.asSentence(UNREACHABLE));
    expect(said(null)).toBe(`${t('notRespondingShort')}.`);
    repositories.begin(RepositoryAction.Add, null);
    expect(repositories.addError).toBe(null);
  });

  it('a refusal on a row is said on that row and kept when the list is read again', () => {
    const repositories = model(BUILT_IN, OTHER);
    repositories.begin(RepositoryAction.SignOut, OTHER.address);
    repositories.fail(OTHER.address, answerOf(500, { error: SESSION_KEPT }));
    repositories.end();
    repositories.take(list(BUILT_IN, { ...OTHER, account: null }));

    expect(repositories.rows.map((row) => row.error)).toEqual([
      null, Messages.asSentence(SESSION_KEPT)]);

    expect(repositories.rows[1]?.signedIn).toBe(false);
  });

  it('a refusal about a repository no longer in the list is said above the list', () => {
    const repositories = model(BUILT_IN, OTHER);
    repositories.begin(RepositoryAction.Remove, OTHER.address);
    repositories.fail(OTHER.address, answerOf(500, { error: SESSION_KEPT }));
    repositories.end();
    repositories.take(list(BUILT_IN));
    expect(repositories.rows.length).toBe(1);
    expect(repositories.error).toBe(Messages.asSentence(SESSION_KEPT));
  });

  it('Add waits until the list has been read once', () => {
    const repositories = new RepositoriesModel(i18n);
    expect(repositories.canAdd).toBe(false);
    expect(repositories.begin(RepositoryAction.Add, null)).toBe(false);
    repositories.take(list(BUILT_IN));
    expect(repositories.canAdd).toBe(true);
    repositories.begin(RepositoryAction.Add, null);
    expect(repositories.canAdd).toBe(false);
  });

  it('no repository is marked as new when the list before was not known', () => {
    const repositories = new RepositoriesModel(i18n);
    repositories.added(list(BUILT_IN, OTHER));
    expect(repositories.rows.map((row) => row.added)).toEqual([false, false]);
  });

  it('a sign-out that did not reach the repository says so on its row until the next request', () => {
    const repositories = model(BUILT_IN, OTHER);
    repositories.signedOut(OTHER.address, false);

    expect(repositories.rows.map((row) => row.notice)).toEqual([null, t('repositorySignedOutHere')]);

    repositories.begin(RepositoryAction.SignIn, OTHER.address);
    expect(repositories.rows[1]?.notice).toBe(null);
    repositories.end();
    repositories.signedOut(OTHER.address, true);
    expect(repositories.rows[1]?.notice).toBe(null);
  });

  it('only a removal keeps its confirmation when another request begins', () => {
    const repositories = model(BUILT_IN, OTHER);
    repositories.confirm(OTHER.address);
    repositories.begin(RepositoryAction.Remove, OTHER.address);
    expect(repositories.rows[1]?.confirming).toBe(true);
    repositories.end();
    repositories.begin(RepositoryAction.SignOut, OTHER.address);
    expect(repositories.rows[1]?.confirming).toBe(false);
  });

  it('a confirmation for a repository that has left the list is dropped', () => {
    const repositories = model(BUILT_IN, OTHER);
    repositories.confirm(OTHER.address);
    repositories.take(list(BUILT_IN));
    repositories.take(list(BUILT_IN, OTHER));
    expect(repositories.rows[1]?.confirming).toBe(false);
  });

  it('the rows follow the language when it changes', () => {
    const made = model(OTHER);
    made.translate(new Translator(Language.Ukrainian));

    expect(made.rows[0]?.account).toBe(tu('repositorySignedIn', {
      name: 'Olena', role: tu('roleModerator'),
    }));
  });
});
