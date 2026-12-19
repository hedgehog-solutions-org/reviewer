import { describe, expect, it } from 'vitest';
import { appState } from '../../support/app-state';
import { allElements, findElement, getElement } from '../../support/elements';
import fakeHttp, { ok } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import {
  ARCHIVE, MESSAGES, SEEN, message, served, textOf, titleOf,
} from '../../support/repository-messages';
import { t } from '../../support/words';

const shown = async (...messages: Parameters<typeof served>) => {
  const http = fakeHttp({ [MESSAGES]: served(...messages), [SEEN]: ok({}) });
  // WHY: the app draws it by itself, over whatever page it shows.
  const view = renderApp(null, { http, state: appState() });
  await findElement('.dialog.important');

  return { http, ...view };
};

const MARKUP_TITLE = '<i>Title</i>';

describe('<ImportantMessages>', () => {
  it('says which repository sent it and who, with its title and its text', async () => {
    await shown(message('a', { important: true, repository: ARCHIVE, by: 'Maria' }));
    expect(getElement('.important__repository').textContent).toBe(ARCHIVE.name);
    expect(getElement('.important__by').textContent).toBe(t('repositoryMessageFrom', { name: 'Maria' }));
    expect(getElement('.important__title').textContent).toBe(titleOf('a'));
    expect(getElement('.important__text').textContent).toBe(textOf('a'));
  });

  it('shows what the repository wrote as plain text, never as HTML', async () => {
    const text = 'Line one\n<img src="x" onerror="alert(1)">';
    await shown(message('a', { important: true, text, title: MARKUP_TITLE }));
    expect(getElement('.important__text').textContent).toBe(text);
    expect(getElement('.important__title').textContent).toBe(MARKUP_TITLE);
    expect(getElement('.dialog.important').querySelector('i, img')).toBeNull();
  });

  it('has its one button focused, so that Enter takes note of it', async () => {
    const { user } = await shown(message('a', { important: true }));
    expect(getElement('.important__done')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(allElements('.dialog.important')).toHaveLength(0);
  });
});
