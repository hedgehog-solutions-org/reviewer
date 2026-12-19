import { act, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Dialog from '@components/dialog';
import { useRepositoryMessages, useRepositoryMessagesSeams } from '@contexts/repository-messages';
import reportBug from '@contexts/services/report-bug';
import { appState } from '../../support/app-state';
import deferred from '../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../support/elements';
import fakeHttp, { callsBesidesStartReads, ok, type Route } from '../../support/fake-http';
import flush from '../../support/flush';
import renderApp from '../../support/render-app';
import {
  ARCHIVE, MESSAGES, SEEN, message, served,
} from '../../support/repository-messages';

const Probe = () => {
  const {
    rows, unseen, opened, open, close,
  } = useRepositoryMessages();

  const { refresh } = useRepositoryMessagesSeams();

  return (
    <div>
      <p className="probe__unseen">{unseen}</p>
      <p className="probe__opened">{String(opened)}</p>
      <ul>
        {rows.map((row) => (
          <li key={row.key} className="probe__row" data-unseen={String(row.unseen)}>{row.title}</li>
        ))}
      </ul>
      <button type="button" className="probe__open" onClick={open}>open</button>
      <button type="button" className="probe__close" onClick={close}>close</button>
      <button type="button" className="probe__refresh" onClick={() => refresh().catch(reportBug)}>
        refresh
      </button>
    </div>
  );
};

const mount = (routes: Record<string, Route>) => {
  const http = fakeHttp({ [SEEN]: ok({}), ...routes });

  return { http, ...renderApp(<Probe />, { http, state: appState() }) };
};

const QUIET_WAIT = 700;

const pause = (ms: number) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const unseen = () => getElement('.probe__unseen').textContent;
const opened = () => getElement('.probe__opened').textContent;
const titles = () => allElements('.probe__row').map((row) => row.textContent);
const dialog = () => queryElement('.dialog.repository-messages');
const alert = () => queryElement('.dialog.important');
const alertTitles = () => allElements('.important__title').map((title) => title.textContent);

const sentSeen = (http: { calls: readonly { path: string; body?: unknown }[] }) => (
  http.calls.filter((call) => call.path === '/api/messages/seen').map((call) => call.body)
);

describe('<RepositoryMessagesProvider>', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  describe('reading', () => {
    it('reads the messages when the app starts, once, and keeps the order the server gives', async () => {
      const { http } = mount({ [MESSAGES]: served(message('b'), message('a', { seen: true })) });
      await waitFor(() => expect(titles()).toEqual(['Title b', 'Title a']));
      expect(http.calls.filter((call) => call.path === '/api/messages')).toHaveLength(1);
    });

    it('counts the messages not seen', async () => {
      mount({ [MESSAGES]: served(message('a'), message('b', { seen: true }), message('c')) });
      await waitFor(() => expect(unseen()).toBe('2'));
    });

    const FAILURES: readonly (readonly [string, Route])[] = [
      ['does not answer', new Error('down')],
      ['refuses', { status: 500, payload: { error: 'x' } }],
      ['has no such route', { status: 404, payload: { error: 'x' } }],
    ];

    FAILURES.forEach(([what, failure]) => {
      it(`passes over a server that ${what}, without a word`, async () => {
        mount({ [MESSAGES]: failure });
        await flush();
        expect(unseen()).toBe('0');
        expect(titles()).toEqual([]);
        expect(queryElement('.banner')).toBeNull();
      });
    });

    it('reads again when asked, and shows what the server now says', async () => {
      let sent = served(message('a'));
      const { user } = mount({ [MESSAGES]: () => sent });
      await waitFor(() => expect(titles()).toEqual(['Title a']));
      sent = served(message('b'), message('a'));
      await user.click(getElement('.probe__refresh'));
      await waitFor(() => expect(titles()).toEqual(['Title b', 'Title a']));
    });

    it('keeps what a failed reading found, and an answer older than the one shown does not replace it', async () => {
      const first = deferred<RawAnswer>();
      const second = deferred<RawAnswer>();
      const answers = [first, second];
      const { user } = mount({ [MESSAGES]: () => (answers.shift() ?? first).promise });
      await user.click(getElement('.probe__refresh'));
      await act(async () => second.resolve(served(message('new'))));
      await waitFor(() => expect(titles()).toEqual(['Title new']));
      await act(async () => first.resolve(served(message('old'))));
      await flush();
      expect(titles()).toEqual(['Title new']);
    });

    it('a failed reading leaves the messages already read', async () => {
      let answer: Route = served(message('a'));
      const { user } = mount({ [MESSAGES]: () => answer as RawAnswer });
      await waitFor(() => expect(titles()).toEqual(['Title a']));
      answer = new Error('offline');
      await user.click(getElement('.probe__refresh'));
      await flush();
      expect(titles()).toEqual(['Title a']);
    });
  });

  describe('opening', () => {
    it('lists the messages in a dialog, marks the unseen ones, and counts them seen at once', async () => {
      const { http, user } = mount({
        [MESSAGES]: served(message('a'), message('b', { seen: true }), message('c', { repository: ARCHIVE })),
      });

      await waitFor(() => expect(unseen()).toBe('2'));
      await user.click(getElement('.probe__open'));
      expect(opened()).toBe('true');
      expect(dialog()).not.toBeNull();
      expect(allElements('.probe__row').map((row) => row.dataset.unseen)).toEqual(['true', 'false', 'true']);
      expect(unseen()).toBe('0');

      expect(sentSeen(http)).toEqual([{
        seen: { [message('a').repository.address]: ['a'], [ARCHIVE.address]: ['c'] },
      }]);
    });

    it('sends nothing when everything is seen already', async () => {
      const { http, user } = mount({ [MESSAGES]: served(message('a', { seen: true })) });
      await waitFor(() => expect(titles()).toEqual(['Title a']));
      await user.click(getElement('.probe__open'));
      expect(opened()).toBe('true');
      expect(sentSeen(http)).toEqual([]);
    });

    it('opens with no messages at all, and the dialog says there are none', async () => {
      const { user } = mount({ [MESSAGES]: served() });
      await flush();
      await user.click(getElement('.probe__open'));
      expect(getElement('.repository-messages__none')).toBeVisible();
    });

    it('closing takes the dialog away', async () => {
      const { user } = mount({ [MESSAGES]: served(message('a')) });
      await waitFor(() => expect(unseen()).toBe('1'));
      await user.click(getElement('.probe__open'));
      await user.click(getElement('.probe__close'));
      expect(opened()).toBe('false');
      expect(dialog()).toBeNull();
    });

    it('what was seen stays seen when the server, which was not told, still says it is not', async () => {
      const { user } = mount({ [MESSAGES]: served(message('a')), [SEEN]: new Error('offline') });
      await waitFor(() => expect(unseen()).toBe('1'));
      await user.click(getElement('.probe__open'));
      await user.click(getElement('.probe__close'));
      await user.click(getElement('.probe__refresh'));
      await flush();
      expect(unseen()).toBe('0');
    });

    it('a message that arrives later is unseen, and the dialog opened again marks it', async () => {
      let sent = served(message('a'));
      const { http, user } = mount({ [MESSAGES]: () => sent });
      await waitFor(() => expect(unseen()).toBe('1'));
      await user.click(getElement('.probe__open'));
      await user.click(getElement('.probe__close'));
      sent = served(message('b'), message('a'));
      await user.click(getElement('.probe__refresh'));
      await waitFor(() => expect(unseen()).toBe('1'));
      await user.click(getElement('.probe__open'));
      expect(unseen()).toBe('0');
      expect(sentSeen(http).map((body) => JSON.stringify(body))).toHaveLength(2);
    });
  });

  describe('an important message', () => {
    const important = (id: string) => message(id, { important: true });

    it('takes the page by itself when it arrives, alone, and is seen only once the person says so', async () => {
      const { http, user } = mount({ [MESSAGES]: served(important('a'), message('b')) });
      await findElement('.dialog.important');
      expect(alertTitles()).toEqual(['Title a']);
      expect(dialog()).toBeNull();
      expect(unseen()).toBe('2');
      expect(sentSeen(http)).toEqual([]);
      await user.click(getElement('.important__done'));
      expect(alert()).toBeNull();
      expect(unseen()).toBe('1');
      expect(sentSeen(http)).toEqual([{ seen: { [message('a').repository.address]: ['a'] } }]);
    });

    it('Escape takes note of it as its button does', async () => {
      const { http, user } = mount({ [MESSAGES]: served(important('a')) });
      await findElement('.dialog.important');
      await user.keyboard('{Escape}');
      expect(alert()).toBeNull();
      expect(sentSeen(http)).toHaveLength(1);
    });

    it('shows every important message not seen yet together', async () => {
      mount({ [MESSAGES]: served(important('b'), message('c'), important('a')) });
      await findElement('.dialog.important');
      expect(alertTitles()).toEqual(['Title b', 'Title a']);
    });

    it('comes once: noted, it does not come back with the next reading, even if the server was not told', async () => {
      const { user } = mount({ [MESSAGES]: served(important('a')), [SEEN]: new Error('offline') });
      await findElement('.dialog.important');
      await user.click(getElement('.important__done'));
      await user.click(getElement('.probe__refresh'));
      await flush();

      await act(async () => {
        await pause(QUIET_WAIT);
      });

      expect(alert()).toBeNull();
    });

    it('does not come for a message that is not important, or one already seen', async () => {
      mount({ [MESSAGES]: served(message('a'), message('b', { important: true, seen: true })) });
      await flush();
      expect(alert()).toBeNull();
      expect(unseen()).toBe('1');
    });

    it('waits for a dialog that is open to close, and then comes', async () => {
      const Other = () => {
        const [shown, setShown] = useState(true);

        return (
          <>
            {shown && (
              <Dialog title="Other" className="probe__other" onCancel={() => setShown(false)}>
                <button type="button" className="probe__other-close" onClick={() => setShown(false)}>
                  close
                </button>
              </Dialog>
            )}
            <Probe />
          </>
        );
      };

      const http = fakeHttp({ [MESSAGES]: served(important('a')), [SEEN]: ok({}) });
      const { user } = renderApp(<Other />, { http, state: appState() });
      await waitFor(() => expect(unseen()).toBe('1'));

      await act(async () => {
        await pause(QUIET_WAIT);
      });

      expect(alert()).toBeNull();
      await user.click(getElement('.probe__other-close'));
      await waitFor(() => expect(alert()).not.toBeNull(), { timeout: QUIET_WAIT * 3 });
      expect(callsBesidesStartReads(http)).toEqual([]);
    });

    it('waits while the person types in a record, and comes at the next quiet moment', async () => {
      const answer = deferred<RawAnswer>();
      const http = fakeHttp({ [MESSAGES]: () => answer.promise, [SEEN]: ok({}) });

      renderApp(
        <>
          <div
            className="probe__field"
            role="textbox"
            aria-label="field"
            contentEditable="plaintext-only"
            tabIndex={0}
          />
          <Probe />
        </>,
        { http, state: appState() },
      );

      const field = getElement('.probe__field');
      field.focus();
      await act(async () => answer.resolve(served(important('a'))));
      await waitFor(() => expect(unseen()).toBe('1'));

      await act(async () => {
        await pause(QUIET_WAIT);
      });

      expect(field).toHaveFocus();
      expect(alert()).toBeNull();
      act(() => field.blur());
      await waitFor(() => expect(alert()).not.toBeNull(), { timeout: QUIET_WAIT * 3 });
    });

    it('comes again for another important message that arrives later, with that one alone', async () => {
      let sent = served(important('a'));
      const { user } = mount({ [MESSAGES]: () => sent });
      await findElement('.dialog.important');
      await user.click(getElement('.important__done'));
      sent = served(important('b'), important('a'));
      await user.click(getElement('.probe__refresh'));
      await waitFor(() => expect(alertTitles()).toEqual(['Title b']));
    });

    it('waits for the list of messages to be closed before it comes for a newer one', async () => {
      let sent = served(message('a'));
      const { user } = mount({ [MESSAGES]: () => sent });
      await waitFor(() => expect(unseen()).toBe('1'));
      await user.click(getElement('.probe__open'));
      sent = served(important('b'), message('a'));
      await user.click(getElement('.probe__refresh'));
      await waitFor(() => expect(allElements('.repository-messages__item')).toHaveLength(2));
      expect(alert()).toBeNull();
      await user.click(getElement('.repository-messages__close'));
      await waitFor(() => expect(alertTitles()).toEqual(['Title b']), { timeout: QUIET_WAIT * 3 });
    });
  });
});
