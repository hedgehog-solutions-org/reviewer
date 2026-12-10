import { act, screen, waitFor } from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { PartStatus } from '@domain/book';
import type { Editing } from '@typings/editing-context';
import { GuardOutcome } from '@contexts/editing/edit-guard';
import type { ValueHandle } from '@typings/value-handle';
import { appState, reviewingAppState } from '../../support/app-state';
import deferred from '../../support/deferred';
import EditingProbe from '../../support/editing-probe';
import FakeHandle from '../../support/fake-handle';
import type { FakeHttp, Route } from '../../support/fake-http';
import { ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { press } from '../../support/review-probe';
import flush from '../../support/flush';

const NAME = 'fields.name';
const REFUSED: RawAnswer = { status: 422, payload: { error: 'No permission.' } };
const CONFLICT: RawAnswer = { status: 409, payload: { error: 'Changed on disk.' } };

const saves = (http: FakeHttp) => http.calls
  .filter((call) => call.method === 'PUT' && call.path === '/api/books/a')
  .map((call) => call.body);

const typed = (recordIndex = 0, saved = '__Ivan__ Petrenko', text = 'Ivan Petrenko') => (
  new FakeHandle(recordIndex, NAME, saved, text)
);

const focusedOn = (handle: FakeHandle) => Object.assign(handle, { hasFocus: true });

const element = (className: string) => {
  const area = document.createElement('div');
  area.className = className;
  const control = document.createElement('button');
  area.append(control);

  return control;
};

const mount = async (handles: readonly ValueHandle[], routes: Record<string, Route> = {}) => {
  let current: Editing | null = null;

  const onEditing = (editing: Editing) => {
    current = editing;
  };

  const mounted = await mountReview(<EditingProbe handles={handles} onEditing={onEditing} />, {
    routes: { 'PUT /api/books/a': ok({ version: 'v2' }), ...routes },
    ownEditing: true,
  });

  const editing = () => current!;

  return { ...mounted, editing };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('editing values', () => {
  describe('saving', () => {
    it('values are saved one at a time, in the order they were left', async () => {
      const first = deferred<RawAnswer>();
      let answers = 0;
      const one = typed(0);
      const two = typed(1, 'Olena ~~Koval~~', 'Olena Koval');

      const { http, editing } = await mount([one, two], {
        'PUT /api/books/a': () => {
          answers += 1;

          return answers === 1 ? first.promise : ok({ version: 'v3' });
        },
      });

      act(() => {
        editing().left(one, null);
        editing().left(two, null);
      });

      await waitFor(() => expect(saves(http)).toHaveLength(1));
      await flush();
      expect(saves(http)).toHaveLength(1);
      await act(async () => first.resolve(ok({ version: 'v2' })));
      await waitFor(() => expect(saves(http)).toHaveLength(2));
      expect(saves(http).map((body) => (body as { record: string }).record)).toEqual(['r1', 'r2']);
    });

    it('each save sends the version the book has when the save runs', async () => {
      const one = typed(0);
      const two = typed(1, 'Olena ~~Koval~~', 'Olena Koval');
      let answers = 0;

      const { http, editing } = await mount([one, two], {
        'PUT /api/books/a': () => {
          answers += 1;

          return ok({ version: `v${answers + 1}` });
        },
      });

      act(() => {
        editing().left(one, null);
        editing().left(two, null);
      });

      await waitFor(() => expect(saves(http)).toHaveLength(2));
      expect(saves(http).map((body) => (body as { version: string }).version)).toEqual(['v1', 'v2']);
    });

    it('a value whose text equals what is saved is not sent', async () => {
      const same = new FakeHandle(0, NAME, 'Ivan', 'Ivan');
      const { http, editing } = await mount([same]);

      await act(async () => {
        await editing().save(same);
      });

      expect(saves(http)).toEqual([]);
    });

    it('a value left unchanged and without the focus is drawn again from what is saved', async () => {
      const same = new FakeHandle(0, NAME, 'Ivan', 'Ivan');
      const { editing } = await mount([same]);

      await act(async () => {
        await editing().save(same);
      });

      expect(same.reverts).toBe(1);
    });

    it('a value folded away while an earlier save is under way is still saved', async () => {
      const first = deferred<RawAnswer>();
      let answers = 0;
      const one = typed(0);
      const two = typed(1, 'Olena', 'Olena K');

      const { http, editing } = await mount([one], {
        'PUT /api/books/a': () => {
          answers += 1;

          return answers === 1 ? first.promise : ok({ version: 'v3' });
        },
      });

      const unregister = editing().register(two);

      act(() => {
        editing().left(one, null);
        editing().left(two, null);
      });

      await waitFor(() => expect(saves(http)).toHaveLength(1));
      unregister();
      await act(async () => first.resolve(ok({ version: 'v2' })));
      await waitFor(() => expect(saves(http)).toHaveLength(2));

      expect(saves(http)[1]).toEqual({
        version: 'v2', record: 'r2', key: NAME, value: 'Olena K',
      });
    });

    it('a value removed from the page while changed is saved', async () => {
      const two = typed(1, 'Olena', 'Olena K');
      const { http, editing } = await mount([]);
      const unregister = editing().register(two);
      act(() => unregister());
      await waitFor(() => expect(saves(http)).toHaveLength(1));
      expect(saves(http)[0]).toMatchObject({ record: 'r2', value: 'Olena K' });
    });

    it('a value removed from the page with nothing unsaved sends nothing', async () => {
      const same = new FakeHandle(1, NAME, 'Olena');
      const { http, editing } = await mount([]);
      const unregister = editing().register(same);
      act(() => unregister());
      await flush();
      expect(saves(http)).toEqual([]);
    });

    it('an older save\'s answer does not write over newer typing in the same value', async () => {
      const answers = [deferred<RawAnswer>(), deferred<RawAnswer>()];
      const one = typed(0, 'Ivan', 'Ivan P');

      const { http, editing } = await mount([one], {
        'PUT /api/books/a': () => answers[saves(http).length - 1]!.promise,
      });

      act(() => editing().left(one, null));
      await waitFor(() => expect(saves(http)).toHaveLength(1));
      one.typed = 'Ivan Petro';
      act(() => editing().left(one, null));
      await act(async () => answers[0]!.resolve(ok({ version: 'v2' })));
      await waitFor(() => expect(saves(http)).toHaveLength(2));
      expect(one.typed).toBe('Ivan Petro');
      expect(one.reverts).toBe(0);
      expect(saves(http)[1]).toMatchObject({ version: 'v2', value: 'Ivan Petro' });
      await act(async () => answers[1]!.resolve(ok({ version: 'v3' })));
    });

    it('a save answered with a newer version of the book takes that version', async () => {
      const one = typed();
      const { editing } = await mount([one]);

      await act(async () => {
        await editing().save(one);
      });

      expect(screen.getByText('version: v2')).toBeInTheDocument();
      expect(screen.getByText('name r1: Ivan Petrenko')).toBeInTheDocument();
      expect(one.saved).toBe('Ivan Petrenko');
    });

    it('a value saved while it has the focus is not drawn again under the caret', async () => {
      const one = focusedOn(typed());
      const { editing } = await mount([one]);

      await act(async () => {
        await editing().save(one);
      });

      expect(one.reverts).toBe(0);
    });

    it('a save refused while an action waits keeps the typed text, gives the value the focus and leaves the saying to the action', async () => {
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': REFUSED });
      let result;

      await act(async () => {
        result = await editing().flush();
      });

      expect(result).toEqual({ ok: false, reason: 'No permission.' });
      expect(one.typed).toBe('Ivan Petrenko');
      expect(one.focusedAtEnd).toBe(1);
      expect(screen.getByText('notice: -')).toBeInTheDocument();
    });

    it('a value left and refused says why and puts back what is saved', async () => {
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': REFUSED });
      act(() => editing().left(one, null));
      expect(await screen.findByText('notice: Not saved: No permission. (error)')).toBeInTheDocument();
      expect(one.typed).toBe('__Ivan__ Petrenko');
    });

    it('a refused save does not write over newer typing in the same value', async () => {
      const answer = deferred<RawAnswer>();
      const one = typed(0, 'Ivan', 'Ivan P');
      const { http, editing } = await mount([one], { 'PUT /api/books/a': () => answer.promise });
      act(() => editing().left(one, null));
      await waitFor(() => expect(saves(http)).toHaveLength(1));
      one.typed = 'Ivan Petro';
      await act(async () => answer.resolve(REFUSED));
      expect(await screen.findByText('notice: Not saved: No permission. (error)')).toBeInTheDocument();
      expect(one.typed).toBe('Ivan Petro');
      expect(one.saved).toBe('Ivan');
    });

    it('after a refusal and a later successful save the value shows what is saved', async () => {
      const answers = [deferred<RawAnswer>(), deferred<RawAnswer>()];
      const one = typed(0, 'Ivan', 'Ivan P');

      const { http, editing } = await mount([one], {
        'PUT /api/books/a': () => answers[saves(http).length - 1]!.promise,
      });

      act(() => editing().left(one, null));
      await waitFor(() => expect(saves(http)).toHaveLength(1));
      one.typed = 'Ivan Petro';
      act(() => editing().left(one, null));
      await act(async () => answers[0]!.resolve(REFUSED));
      await waitFor(() => expect(saves(http)).toHaveLength(2));
      await act(async () => answers[1]!.resolve(ok({ version: 'v2' })));
      await flush();
      expect(one.typed).toBe('Ivan Petro');
      expect(one.saved).toBe('Ivan Petro');
      expect(one.changed).toBe(false);
    });

    it('a value left and then taken off the page is asked to be saved once', async () => {
      const answer = deferred<RawAnswer>();
      const two = typed(1, 'Olena', 'Olena K');
      const { http, editing } = await mount([], { 'PUT /api/books/a': () => answer.promise });
      const unregister = editing().register(two);
      act(() => editing().left(two, null));
      act(() => unregister());
      await act(async () => answer.resolve(REFUSED));
      await flush();
      expect(saves(http)).toHaveLength(1);
    });

    it('a value left while the server does not answer says to edit it again', async () => {
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': new Error('offline') });
      act(() => editing().left(one, null));

      expect(await screen.findByText(
        'notice: Not saved: Reviewer is not responding. Edit the value again. (error)',
      )).toBeInTheDocument();
    });

    it('a value left that the file changed under says so and reads the book again', async () => {
      const one = typed();
      const { http, editing } = await mount([one], { 'PUT /api/books/a': CONFLICT });
      act(() => editing().left(one, null));

      expect(await screen.findByText(
        'notice: File changed on disk — reloaded. Your last edit was not saved. (error)',
      )).toBeInTheDocument();

      await waitFor(() => expect(http.calls.filter((call) => call.path === '/api/books/a'
        && call.method === 'GET')).toHaveLength(2));
    });

    it('a save answered after another book was opened marks nothing saved and says nothing', async () => {
      const late = deferred<RawAnswer>();
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': () => late.promise });
      act(() => editing().left(one, null));
      press('open b');
      await screen.findByText('book: b at 1');
      await act(async () => late.resolve(REFUSED));
      await flush();
      expect(screen.getByText('notice: -')).toBeInTheDocument();
      expect(one.reverts).toBe(0);
    });

    it('a value saved while its book is read again is marked saved', async () => {
      const late = deferred<RawAnswer>();
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': () => late.promise });
      act(() => editing().left(one, null));
      press('reopen');
      await screen.findByText(/landed: placed#2/);
      await act(async () => late.resolve(ok({ version: 'v2' })));
      await flush();
      expect(one.saved).toBe('Ivan Petrenko');
      expect(screen.getByText('version: v2')).toBeInTheDocument();
    });

    it('a save taken after another book was opened is not marked saved there', async () => {
      const late = deferred<RawAnswer>();
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': () => late.promise });
      act(() => editing().left(one, null));
      press('open b');
      await screen.findByText('book: b at 1');
      await act(async () => late.resolve(ok({ version: 'v2' })));
      await flush();
      expect(one.saved).toBe('__Ivan__ Petrenko');
      expect(screen.getByText('version: v1')).toBeInTheDocument();
    });
  });

  describe('leaving a value for somewhere else', () => {
    it('moving the focus to the repository bar or a dialog does not save yet', async () => {
      const one = typed();
      const { http, editing } = await mount([one]);

      act(() => {
        editing().left(one, element('repository-bar'));
        editing().left(one, element('dialog'));
      });

      await flush();
      expect(saves(http)).toEqual([]);
    });

    it('a value left for another control is saved', async () => {
      const one = typed();
      const { http, editing } = await mount([one]);
      act(() => editing().left(one, element('part__head')));
      await waitFor(() => expect(saves(http)).toHaveLength(1));
    });

    it('the focus arriving anywhere else saves what was left for the bar', async () => {
      const one = typed();
      const { http, editing } = await mount([one]);
      act(() => editing().left(one, element('repository-bar')));
      act(() => editing().focusArrived(element('panel')));
      await waitFor(() => expect(saves(http)).toHaveLength(1));
    });

    it('the focus arriving in a dialog or the bar saves nothing', async () => {
      const one = typed();
      const { http, editing } = await mount([one]);
      act(() => editing().focusArrived(element('dialog')));
      await flush();
      expect(saves(http)).toEqual([]);
    });

    it('the focus arriving while an action holds the transcript saves nothing', async () => {
      const one = typed();
      const action = deferred<undefined>();
      const { http, editing } = await mount([new FakeHandle(1, NAME, 'Olena')]);

      act(() => {
        editing().guarded(() => action.promise).catch(() => {});
      });

      await screen.findByText('locked: yes');
      editing().register(one);
      act(() => editing().focusArrived(element('panel')));
      await flush();
      expect(saves(http)).toEqual([]);
      await act(async () => action.resolve(undefined));
    });

    it('pending values are the ones not saved, the focused one first', async () => {
      const one = typed(0);
      const same = new FakeHandle(1, NAME, 'Olena');
      const two = focusedOn(typed(2, 'Taras', 'Taras P'));
      const { editing } = await mount([one, same, two]);
      expect(editing().pending()).toEqual([two, one]);
    });
  });

  describe('an action that reads the book again', () => {
    it('while an action reads the book again no value can be changed', async () => {
      const action = deferred<undefined>();
      const { editing } = await mount([]);
      let running: Promise<unknown> = Promise.resolve();

      act(() => {
        running = editing().guarded(() => action.promise);
      });

      expect(await screen.findByText('locked: yes')).toBeInTheDocument();
      expect(editing().locked).toBe(true);

      await act(async () => {
        action.resolve(undefined);
        await running;
      });

      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('an action that reads the book again saves every pending value first, and does not run when one is refused', async () => {
      const one = typed(0);
      const two = typed(1, 'Olena', 'Olena K');
      const action = vi.fn(async () => {});
      const { http, editing } = await mount([one, two], { 'PUT /api/books/a': REFUSED });
      let result;

      await act(async () => {
        result = await editing().guarded(action);
      });

      expect(result).toEqual({ outcome: GuardOutcome.Refused, reason: 'No permission.' });
      expect(action).not.toHaveBeenCalled();
      expect(saves(http)).toHaveLength(1);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('an action runs once every pending value is saved', async () => {
      const one = typed(0);
      const two = typed(1, 'Olena', 'Olena K');
      const { http, editing } = await mount([one, two]);

      const action = vi.fn(async () => {
        expect(saves(http)).toHaveLength(2);
      });

      await act(async () => {
        await editing().guarded(action);
      });

      expect(action).toHaveBeenCalledOnce();
    });

    it('a save while the server does not answer says it is not responding and unlocks', async () => {
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': new Error('offline') });
      let result;

      await act(async () => {
        result = await editing().guarded(async () => {});
      });

      expect(result).toEqual({ outcome: GuardOutcome.Refused, reason: 'Reviewer is not responding.' });
      expect(screen.getByText('locked: no')).toBeInTheDocument();
      expect(one.typed).toBe('Ivan Petrenko');
    });

    it('a conflict on a pending value stops the action, says why and reads nothing again', async () => {
      const one = typed();
      const { http, editing } = await mount([one], { 'PUT /api/books/a': CONFLICT });
      let result;

      await act(async () => {
        result = await editing().guarded(async () => {});
      });

      expect(result).toEqual({
        outcome: GuardOutcome.Refused, reason: 'The file was changed on disk by another program.',
      });

      expect(http.calls.filter((call) => call.method === 'GET' && call.path === '/api/books/a'))
        .toHaveLength(1);
    });

    it('an action that throws lets the transcript go, and the error goes on', async () => {
      const { editing } = await mount([]);
      let failure: unknown = null;

      await act(async () => {
        await editing().guarded(async () => {
          throw new Error('bug');
        }).catch((error: unknown) => {
          failure = error;
        });
      });

      expect(failure).toEqual(new Error('bug'));
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('an action under way keeps the transcript held across a re-render of the provider', async () => {
      const action = deferred<undefined>();
      const { editing } = await mount([], { 'PUT /api/settings': ok(reviewingAppState({ language: 'uk' })) });
      let running: Promise<unknown> = Promise.resolve();

      act(() => {
        running = editing().guarded(() => action.promise);
      });

      await screen.findByText('locked: yes');
      press('speak uk');
      await flush();
      expect(screen.getByText('locked: yes')).toBeInTheDocument();
      let second;

      await act(async () => {
        second = await editing().guarded(async () => {});
      });

      expect(second).toEqual({ outcome: GuardOutcome.Busy });

      await act(async () => {
        action.resolve(undefined);
        await running;
      });

      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('the transcript is let go when editing ends while an action runs', async () => {
      const action = deferred<undefined>();
      const { editing } = await mount([]);

      act(() => {
        editing().guarded(() => action.promise).catch(() => {});
      });

      await screen.findByText('locked: yes');
      press('end editing');
      expect(await screen.findByText('locked: no')).toBeInTheDocument();
      await act(async () => action.resolve(undefined));
    });
  });

  describe('leaving the book', () => {
    it('leaving with a value the server refuses asks: discard or go back', async () => {
      const one = typed();
      const { http } = await mount([one], { 'PUT /api/books/a': REFUSED });
      press('choose b');
      expect(await screen.findByText('question: No permission.')).toBeInTheDocument();
      expect(http.calls.map((call) => call.path)).not.toContain('/api/books/b');
    });

    it('go back keeps the value as typed, focuses it and stays in the book', async () => {
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': REFUSED });
      press('choose b');
      await screen.findByText('question: No permission.');
      act(() => editing().answerLeave(false));
      await flush();
      expect(screen.getByText('book: a at 0')).toBeInTheDocument();
      expect(one.focusedAtEnd).toBe(1);
      expect(one.typed).toBe('Ivan Petrenko');
    });

    it('discard puts back what is saved and leaves the book', async () => {
      const one = typed();
      const { editing } = await mount([one], { 'PUT /api/books/a': REFUSED });
      press('choose b');
      await screen.findByText('question: No permission.');
      act(() => editing().answerLeave(true));
      expect(await screen.findByText('book: b at 1')).toBeInTheDocument();
      expect(one.typed).toBe('__Ivan__ Petrenko');
    });

    it('leaving saves every pending value first, and goes on when they are taken', async () => {
      const one = typed();
      const { http } = await mount([one]);
      press('choose b');
      expect(await screen.findByText('book: b at 1')).toBeInTheDocument();
      expect(saves(http)).toHaveLength(1);
    });

    it('going back to the folders with a refused value asks too', async () => {
      const one = typed();

      const { http } = await mount([one], {
        'PUT /api/books/a': REFUSED, 'PUT /api/position': ok({}), 'POST /api/close': ok(appState()),
      });

      press('back');
      expect(await screen.findByText('question: No permission.')).toBeInTheDocument();
      expect(http.calls.map((call) => call.path)).not.toContain('/api/close');
    });

    it('a value left while leaving is asked about is not saved on its own', async () => {
      const one = typed();
      const other = typed(1, 'Olena', 'Olena K');
      const { http, editing } = await mount([one], { 'PUT /api/books/a': REFUSED });
      press('choose b');
      await screen.findByText('question: No permission.');
      act(() => editing().left(other, null));
      await flush();
      expect(saves(http)).toHaveLength(1);
      act(() => editing().answerLeave(false));
    });

    it('the question goes away unanswered when editing ends, and the book stays', async () => {
      const one = typed();
      await mount([one], { 'PUT /api/books/a': REFUSED });
      press('choose b');
      await screen.findByText('question: No permission.');
      press('end editing');
      await flush();
      expect(screen.getByText('book: a at 0')).toBeInTheDocument();
    });
  });

  describe('finding a value and asking whether the book is being left', () => {
    it('a value is found by its book, its record and its key', async () => {
      const one = new FakeHandle(0, NAME, 'Ivan', 'Ivan', 'r1');
      const moved = new FakeHandle(0, NAME, 'Olena', 'Olena', 'r9');
      const { editing } = await mount([one, moved]);
      expect(editing().handleAt('a', 'r9', NAME)).toBe(moved);
      expect(editing().handleAt('a', 'r1', NAME)).toBe(one);
    });

    it('no value is found for another book, record or key', async () => {
      const { editing } = await mount([new FakeHandle(0, NAME, 'Ivan', 'Ivan', 'r1')]);
      expect(editing().handleAt('b', 'r1', NAME)).toBeUndefined();
      expect(editing().handleAt('a', 'r2', NAME)).toBeUndefined();
      expect(editing().handleAt('a', 'r1', 'no')).toBeUndefined();
    });

    it('the book is being left while the question about a refused value is asked, and not after', async () => {
      const { editing } = await mount([typed()], { 'PUT /api/books/a': REFUSED });
      expect(editing().leaving()).toBe(false);
      press('choose b');
      await screen.findByText('question: No permission.');
      expect(editing().leaving()).toBe(true);
      act(() => editing().answerLeave(false));
      await flush();
      expect(editing().leaving()).toBe(false);
    });
  });

  describe('the page going away', () => {
    it('the value being edited is saved when asked as the page hides', async () => {
      const one = focusedOn(typed());
      const { http, editing } = await mount([one]);
      act(() => editing().pageHidden());
      await waitFor(() => expect(saves(http)).toHaveLength(1));
    });

    it('a pending value without the focus is saved when the page hides', async () => {
      const one = typed();
      const { http, editing } = await mount([one]);
      act(() => editing().pageHidden());
      await waitFor(() => expect(saves(http)).toHaveLength(1));
    });

    it('the value being edited is sent with keepalive as the page goes away', async () => {
      const one = focusedOn(typed());
      const { http, editing } = await mount([one]);
      act(() => editing().saveOnLeaving());

      expect(http.calls.at(-1)).toEqual({
        method: 'PUT',
        path: '/api/books/a',
        body: {
          version: 'v1', record: 'r1', key: NAME, value: 'Ivan Petrenko',
        },
        keepalive: true,
      });
    });

    it('only the value being edited, or else the first pending one, is sent as the page goes away', async () => {
      const one = typed(0);
      const two = focusedOn(typed(1, 'Olena ~~Koval~~', 'Olena Koval'));
      const { http, editing } = await mount([one, two]);
      act(() => editing().saveOnLeaving());
      expect(saves(http).map((body) => (body as { record: string }).record)).toEqual(['r2']);
      two.hasFocus = false;
      act(() => editing().saveOnLeaving());
      expect(saves(http).map((body) => (body as { record: string }).record)).toEqual(['r2', 'r1']);
    });

    it('nothing is sent as the page goes away when no value has unsaved text', async () => {
      const one = focusedOn(new FakeHandle(0, NAME, 'Ivan'));
      const { http, editing } = await mount([one]);
      act(() => editing().saveOnLeaving());
      expect(saves(http)).toEqual([]);
    });
  });

  describe('a part\'s status', () => {
    it('a status is sent once every pending value is saved', async () => {
      const one = typed();
      const { http, editing } = await mount([one], { 'PUT /api/books/a/status': ok({ version: 'v3' }) });
      act(() => editing().setStatus('p1', PartStatus.Done));
      expect(await screen.findByText('version: v3')).toBeInTheDocument();
      const writes = http.calls.filter((call) => call.method === 'PUT').map((call) => call.path);
      expect(writes).toEqual(['/api/books/a', '/api/books/a/status']);
      expect(http.calls.at(-1)?.body).toEqual({ version: 'v2', part: 'p1', status: 'done' });
    });

    it('a status is not sent when a pending value is refused: it says why and goes back', async () => {
      const one = typed();
      const { http, editing } = await mount([one], { 'PUT /api/books/a': REFUSED });
      act(() => editing().setStatus('p1', PartStatus.Done));
      expect(await screen.findByText('notice: Not saved: No permission. (error)')).toBeInTheDocument();
      expect(screen.getByText('redrawn: 1')).toBeInTheDocument();
      expect(http.calls.map((call) => call.path)).not.toContain('/api/books/a/status');
    });
  });
});
