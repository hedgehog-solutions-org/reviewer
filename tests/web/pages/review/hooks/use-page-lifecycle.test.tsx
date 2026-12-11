import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Transcript from '@pages/review/components/transcript';
import useFocusArrival from '@pages/review/hooks/use-focus-arrival';
import usePageLifecycle from '@pages/review/hooks/use-page-lifecycle';
import type { FakeHttp } from '../../../support/fake-http';
import { ok } from '../../../support/fake-http';
import { allElements, getElement } from '../../../support/elements';
import mountReview from '../../../support/mount-review';
import flush from '../../../support/flush';

const Lifecycle = () => {
  usePageLifecycle();
  useFocusArrival();

  return null;
};

const writes = (http: FakeHttp) => http.calls.filter((call) => call.method === 'PUT');

const typing = async (focused = true) => {
  const ui = (
    <>
      <Transcript />
      <Lifecycle />
    </>
  );

  const mounted = await mountReview(ui, { routes: { 'PUT /api/books/a': ok({ version: 'v2' }) } });
  fireEvent.click(getElement('.part[data-part="p1"] .part__head'));
  const value = getElement('.value[data-record="0"][data-key="fields.name"]');
  value.focus();
  value.replaceChildren('Ivan');

  if (!focused) {
    const bar = document.createElement('div');
    bar.className = 'repository-bar';
    const pull = document.createElement('button');
    bar.append(pull);
    document.body.append(bar);
    act(() => pull.focus());
  }

  return mounted;
};

const hidden = (is: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => is });
  fireEvent(document, new Event('visibilitychange'));
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  document.querySelector('.repository-bar')?.remove();
  vi.restoreAllMocks();
});

describe('usePageLifecycle()', () => {
  describe('the page hiding or going away', () => {
    it('when the page hides, the value being edited is saved', async () => {
      const { http } = await typing();
      hidden(true);
      await waitFor(() => expect(writes(http)).toHaveLength(1));

      expect(writes(http)[0]?.body).toEqual({
        version: 'v1', record: 'r1', key: 'fields.name', value: 'Ivan',
      });

      expect(writes(http)[0]?.keepalive).toBeUndefined();
    });

    it('the page shown again saves nothing', async () => {
      const { http } = await typing();
      hidden(false);
      await flush();
      expect(writes(http)).toEqual([]);
    });

    it('the page going away has editing send the value being typed', async () => {
      const { http } = await typing();
      fireEvent(window, new Event('pagehide'));

      expect(writes(http)).toEqual([{
        method: 'PUT',
        path: '/api/books/a',
        body: {
          version: 'v1', record: 'r1', key: 'fields.name', value: 'Ivan',
        },
        keepalive: true,
      }]);
    });

    it('a value left for the repository bar is sent too when the page goes away', async () => {
      const { http } = await typing(false);
      fireEvent(window, new Event('pagehide'));
      expect(writes(http)).toHaveLength(1);
    });
  });

  describe('the focus arriving elsewhere', () => {
    it('a value left for the repository bar is not saved while the focus stays there', async () => {
      const { http } = await typing(false);
      await flush();
      expect(writes(http)).toEqual([]);
    });

    it('a value left for the repository bar is saved once the focus arrives anywhere else', async () => {
      const { http } = await typing(false);
      act(() => allElements('.part__head')[0]!.focus());
      await waitFor(() => expect(writes(http)).toHaveLength(1));
    });
  });
});
