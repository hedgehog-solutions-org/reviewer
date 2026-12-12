import { waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import RepositoryMessagesBell from '@components/repository-messages-bell';
import { appState } from '../../support/app-state';
import { getElement, queryElement } from '../../support/elements';
import fakeHttp, { ok } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import {
  MESSAGES, SEEN, message, served,
} from '../../support/repository-messages';
import tipOf from '../../support/tips';
import { t, tc } from '../../support/words';

const mount = (answer: ReturnType<typeof served> | Error, hidden = false) => {
  const http = fakeHttp({ [MESSAGES]: answer, [SEEN]: ok({}) });

  return renderApp(<RepositoryMessagesBell className="probe__bell" hidden={hidden} />, {
    http, state: appState(),
  });
};

const bell = () => getElement('.probe__bell');
const dot = () => getElement('.messages-bell__dot');

describe('<RepositoryMessagesBell>', () => {
  it('is there with no messages, without a dot, and its tip names it', async () => {
    mount(served());
    await waitFor(() => expect(tipOf(bell())).toBe(t('repositoryMessagesTitle')));
    expect(dot()).not.toBeVisible();
    expect(bell()).toHaveAccessibleName(t('repositoryMessagesTitle'));
    expect(bell()).not.toHaveClass('messages-bell--fresh');
  });

  it('is there when no repository answers, without a dot', async () => {
    mount(new Error('offline'));
    expect(bell()).toBeVisible();
    expect(dot()).not.toBeVisible();
  });

  it('has a dot when there are unseen messages, and its tip says how many', async () => {
    mount(served(message('a'), message('b'), message('c', { seen: true })));
    const said = `${t('repositoryMessagesTitle')} · ${tc(2, 'repositoryMessagesUnseen', { count: 2 })}`;
    await waitFor(() => expect(tipOf(bell())).toBe(said));
    expect(dot()).toBeVisible();
    expect(bell()).toHaveClass('messages-bell--fresh');
    expect(bell()).toHaveAccessibleName(said);
  });

  it('says one in the singular', async () => {
    mount(served(message('a')));
    const said = `${t('repositoryMessagesTitle')} · ${tc(1, 'repositoryMessagesUnseen', { count: 1 })}`;
    await waitFor(() => expect(tipOf(bell())).toBe(said));
  });

  it('has no dot when everything is seen', async () => {
    mount(served(message('a', { seen: true })));
    await waitFor(() => expect(tipOf(bell())).toBe(t('repositoryMessagesTitle')));
    expect(dot()).not.toBeVisible();
  });

  it('loses its dot when it is pressed, and opens the dialog', async () => {
    const { user } = mount(served(message('a')));
    await waitFor(() => expect(dot()).toBeVisible());
    await user.click(bell());
    expect(getElement('.dialog.repository-messages')).toBeInTheDocument();
    expect(dot()).not.toBeVisible();
  });

  it('can be hidden', () => {
    mount(served(message('a')), true);
    expect(bell()).not.toBeVisible();
    expect(queryElement('.dialog.repository-messages')).toBeNull();
  });
});
