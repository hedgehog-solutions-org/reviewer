import { waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import RepositoryMessagesBell from '@components/repository-messages-bell';
import { appState } from '../../support/app-state';
import { allElements, getElement, queryElement } from '../../support/elements';
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import {
  ARCHIVE, HEDGEHOG, MESSAGES, SEEN, message, served, textOf, titleOf,
} from '../../support/repository-messages';
import { t } from '../../support/words';

const mount = async (routes: Record<string, Route>) => {
  const http = fakeHttp({ [SEEN]: ok({}), ...routes });
  const view = renderApp(<RepositoryMessagesBell className="probe__bell" />, { http, state: appState() });
  await waitFor(() => expect(http.calls.length).toBeGreaterThan(0));

  return { http, ...view };
};

const open = async (routes: Record<string, Route>) => {
  const view = await mount(routes);
  await view.user.click(getElement('.probe__bell'));

  return view;
};

const MARKUP_TITLE = '<i>Title</i>';

const dialog = () => getElement('.dialog.repository-messages');
const items = () => allElements('.repository-messages__item');
const inItem = (index: number, selector: string) => getElement(selector, items()[index]);

describe('<RepositoryMessagesDialog>', () => {
  it('lists the messages as they are served, newest first, each with its repository, date, sender, title and text', async () => {
    await open({
      [MESSAGES]: served(
        message('new', { repository: ARCHIVE, by: 'Maria' }),
        message('old', { at: '2026-12-01T09:00:00.000Z' }),
      ),
    });

    expect(getElement('.dialog__title', dialog()).textContent).toBe(t('repositoryMessagesTitle'));
    expect(items()).toHaveLength(2);
    expect(inItem(0, '.repository-messages__repository').textContent).toBe(ARCHIVE.name);
    expect(inItem(0, '.repository-messages__by').textContent).toBe(t('repositoryMessageFrom', { name: 'Maria' }));
    expect(inItem(0, '.repository-messages__title').textContent).toBe(titleOf('new'));
    expect(inItem(0, '.repository-messages__text').textContent).toBe(textOf('new'));
    expect(inItem(0, '.repository-messages__date').textContent).not.toBe('');
    expect(inItem(1, '.repository-messages__repository').textContent).toBe(HEDGEHOG.name);
    expect(inItem(1, '.repository-messages__title').textContent).toBe(titleOf('old'));
    expect(inItem(1, '.repository-messages__date').textContent).not.toBe(inItem(0, '.repository-messages__date').textContent);
  });

  it('shows the text as plain text with its line breaks kept, and never as HTML', async () => {
    const text = 'Line one\nLine <b>two</b>\n<img src="x" onerror="alert(1)">';
    await open({ [MESSAGES]: served(message('a', { text, title: MARKUP_TITLE })) });

    expect(inItem(0, '.repository-messages__text').textContent).toBe(text);
    expect(inItem(0, '.repository-messages__title').textContent).toBe(MARKUP_TITLE);
    expect(dialog().querySelector('b, i, img')).toBeNull();
  });

  it('marks the messages unseen when it was opened, and only those', async () => {
    await open({ [MESSAGES]: served(message('a'), message('b', { seen: true })) });

    expect(items().map((item) => item.classList.contains('repository-messages__item--unseen')))
      .toEqual([true, false]);

    expect(getElement('.repository-messages__tag--new', items()[0])).toBeVisible();
    expect(inItem(0, '.repository-messages__tag--new').textContent).toBe(t('repositoryMessageNew'));
    expect(getElement('.repository-messages__tag--new', items()[1])).not.toBeVisible();
  });

  it('marks an important message so', async () => {
    await open({ [MESSAGES]: served(message('a', { important: true, seen: true }), message('b')) });

    expect(inItem(0, '.repository-messages__tag--important')).toBeVisible();
    expect(inItem(0, '.repository-messages__tag--important').textContent).toBe(t('repositoryMessageImportant'));
    expect(inItem(1, '.repository-messages__tag--important')).not.toBeVisible();
  });

  it('opening it marks the messages seen: opened again, none is unseen', async () => {
    const { http, user } = await open({ [MESSAGES]: served(message('a')) });
    await user.click(getElement('.repository-messages__close'));
    await user.click(getElement('.probe__bell'));

    expect(items()[0]?.classList.contains('repository-messages__item--unseen')).toBe(false);
    expect(http.calls.filter((call) => call.path === '/api/messages/seen')).toHaveLength(1);

    expect(http.calls.find((call) => call.path === '/api/messages/seen')?.body)
      .toEqual({ seen: { [HEDGEHOG.address]: ['a'] } });
  });

  it('with no message at all it says there are none', async () => {
    await open({ [MESSAGES]: served() });

    expect(getElement('.repository-messages__none').textContent).toBe(t('repositoryMessagesNone'));
    expect(getElement('.repository-messages__list')).not.toBeVisible();
    expect(items()).toHaveLength(0);
  });

  it('when no repository answers it says there are none, too', async () => {
    await open({ [MESSAGES]: new Error('offline') });

    expect(getElement('.repository-messages__none')).toBeVisible();
  });

  it('closes with a press on the page beside it, and not with one inside it', async () => {
    const { user } = await open({ [MESSAGES]: served(message('a')) });
    await user.pointer({ keys: '[MouseLeft]', target: getElement('.repository-messages__title') });
    expect(dialog()).toBeInTheDocument();
    await user.pointer({ keys: '[MouseLeft]', target: dialog() });
    expect(queryElement('.dialog.repository-messages')).toBeNull();
  });

  it('closes with its button, and with Escape', async () => {
    const { user } = await open({ [MESSAGES]: served(message('a')) });
    await user.click(getElement('.repository-messages__close'));
    expect(queryElement('.dialog.repository-messages')).toBeNull();
    await user.click(getElement('.probe__bell'));
    expect(dialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(queryElement('.dialog.repository-messages')).toBeNull();
  });
});
