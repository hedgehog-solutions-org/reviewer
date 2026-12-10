import {
  fireEvent, screen, waitFor,
} from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import HomePage from '@pages/home';
import { appState } from '../../support/app-state';
import deferred from '../../support/deferred';
import fakeHttp, { ok } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import tipOf from '../../support/tips';
import { allElements } from '../../support/elements';

const FOLDERS = [
  { path: '/books/1946', name: '1946', exists: true },
  { path: '/books/1947', name: '1947', exists: false },
];

const appStateWithRecent = (more = {}) => appState({ recent: FOLDERS, ...more });
const homeElement = (container: Element) => container.querySelector('.home')!;
const recentOpen = (index: number) => allElements('.recent__open')[index]!;

describe('the home page', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('the recent folders', () => {
    it('hides the sidebar when there are no recent folders', () => {
      const { container } = renderApp(<HomePage />, { state: appState() });
      expect(container.querySelector('.recent')).toHaveAttribute('hidden');
    });

    it('shows the sidebar when there are recent folders', () => {
      const { container } = renderApp(<HomePage />, { state: appStateWithRecent() });
      expect(container.querySelector('.recent')).not.toHaveAttribute('hidden');
    });

    it('marks a folder that no longer exists and cannot open it', () => {
      const { container } = renderApp(<HomePage />, { state: appStateWithRecent() });
      const missing = recentOpen(1);

      expect(tipOf(missing)).toBe('This folder no longer exists');
      expect(missing).toBeDisabled();
      expect(missing.closest('li')).toHaveClass('recent__item--missing');
      expect(container.querySelectorAll('.recent__item--missing')).toHaveLength(1);
    });

    it('an existing folder has its path as its tip', () => {
      renderApp(<HomePage />, { state: appStateWithRecent() });
      expect(tipOf(recentOpen(0))).toBe('/books/1946');
      expect(recentOpen(0)).toBeEnabled();
    });

    it('opens a recent folder when it is clicked', async () => {
      const http = fakeHttp({ 'POST /api/open': ok(appState({ folder: '/books/1946' })) });

      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });
      await user.click(recentOpen(0));

      expect(http.calls).toContainEqual(expect.objectContaining({ path: '/api/open' }));
      expect(http.calls[0]?.body).toEqual({ path: '/books/1946' });
    });

    it('lists recent folders in the order the server gives', () => {
      const { container } = renderApp(<HomePage />, { state: appStateWithRecent() });
      const names = [...container.querySelectorAll('.recent__name')].map((n) => n.textContent);

      expect(names).toEqual(['1946', '1947']);
    });

    it('shows each folder\'s name with its path, the path read left to right', () => {
      const { container } = renderApp(<HomePage />, { state: appStateWithRecent() });
      const item = container.querySelector('.recent__item')!;

      expect(item.querySelector('.recent__name')).toHaveTextContent('1946');
      expect(item.querySelector('.recent__path')?.textContent).toBe('\u200e/books/1946');
    });

    it('removes a folder from the list without touching the folder', async () => {
      const fresh = appState({ recent: [FOLDERS[1]!] });
      const http = fakeHttp({ 'DELETE /api/recent': ok(fresh) });
      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });

      const forget = screen.getAllByRole('button', { name: /^Remove from this list/ })[0]!;

      expect(tipOf(forget)).toBe('Remove from this list (the folder itself is not touched)');
      await user.click(forget);
      await waitFor(() => expect(http.calls).toHaveLength(1));

      expect(http.calls[0]).toEqual({
        method: 'DELETE', path: '/api/recent', body: { path: '/books/1946' },
      });

      await waitFor(() => expect(screen.queryByText('1946')).not.toBeInTheDocument());
      expect(screen.getByText('1947')).toBeInTheDocument();
    });
  });

  describe('the Open folder… button', () => {
    it('picks a folder with the system dialog in the desktop window and opens it', async () => {
      const pick = vi.fn(async () => '/books/1950');
      const http = fakeHttp({ 'POST /api/open': ok(appState({ folder: '/books/1950' })) });

      const { user } = renderApp(<HomePage />, {
        state: appState(), http, desktop: { pick_folder: pick },
      });

      await user.click(screen.getByRole('button', { name: 'Open folder…' }));
      expect(pick).toHaveBeenCalledOnce();
      await waitFor(() => expect(http.calls[0]?.body).toEqual({ path: '/books/1950' }));
    });

    it('opens nothing when the system dialog is cancelled', async () => {
      const http = fakeHttp({});

      const { user } = renderApp(<HomePage />, {
        state: appState(), http, desktop: { pick_folder: async () => null },
      });

      await user.click(screen.getByRole('button', { name: 'Open folder…' }));
      expect(http.calls).toEqual([]);
    });

    it('is disabled when the server says this is not the desktop window', () => {
      renderApp(<HomePage />, { state: appState({ desktop: false }), desktop: {} });
      const open = screen.getByRole('button', { name: 'Open folder…' });
      expect(open).toBeDisabled();
      expect(tipOf(open)).toBe('Available in the Reviewer app');
    });

    it('is offered when the server says this is the desktop window', () => {
      renderApp(<HomePage />, { state: appState({ desktop: true }) });
      const open = screen.getByRole('button', { name: 'Open folder…' });
      expect(open).toBeEnabled();
      expect(tipOf(open)).toBeNull();
    });

    it('does nothing when the window api is not there yet at the click', async () => {
      const http = fakeHttp({});
      const { user } = renderApp(<HomePage />, { state: appState({ desktop: true }), http });
      await user.click(screen.getByRole('button', { name: 'Open folder…' }));
      expect(http.calls).toEqual([]);
    });

    it('reports a bug in the system dialog instead of swallowing it', async () => {
      const report = vi.spyOn(console, 'error').mockImplementation(() => {});
      const bug = new RangeError('a bug');

      const { user } = renderApp(<HomePage />, {
        state: appState(),
        desktop: {
          pick_folder: async () => {
            throw bug;
          },
        },
      });

      await user.click(screen.getByRole('button', { name: 'Open folder…' }));
      await waitFor(() => expect(report).toHaveBeenCalledWith(bug));
    });
  });

  it('offers to find a book or a record', () => {
    renderApp(<HomePage />, { state: appState() });
    expect(screen.getByRole('button', { name: 'Find a book or a record…' })).toBeEnabled();
  });

  describe('the drop hint', () => {
    it('is shown when the server says this is the desktop window', () => {
      renderApp(<HomePage />, { state: appState({ desktop: true }) });
      expect(screen.getByText('or drop a folder here')).toBeInTheDocument();
    });

    it('is not shown when the server says this is not the desktop window', () => {
      renderApp(<HomePage />, { state: appState({ desktop: false }), desktop: {} });
      expect(screen.queryByText('or drop a folder here')).not.toBeInTheDocument();
    });
  });

  describe('a folder dragged over the window', () => {
    it('highlights the page while it is over the window', () => {
      const { container } = renderApp(<HomePage />, { state: appState() });
      fireEvent.dragEnter(container.querySelector('.welcome__logo')!);
      expect(homeElement(container)).toHaveClass('home--dropping');
    });

    it('keeps the highlight while it crosses from one element to another', () => {
      const { container } = renderApp(<HomePage />, { state: appState() });
      fireEvent.dragEnter(container.querySelector('.welcome__logo')!);
      fireEvent.dragEnter(container.querySelector('.welcome__name')!);
      fireEvent.dragLeave(container.querySelector('.welcome__logo')!);
      expect(homeElement(container)).toHaveClass('home--dropping');
    });

    it('ends the highlight when it leaves the window', () => {
      const { container } = renderApp(<HomePage />, { state: appState() });
      fireEvent.dragEnter(container.querySelector('.welcome__logo')!);
      fireEvent.dragLeave(container.querySelector('.welcome__logo')!);
      expect(homeElement(container)).not.toHaveClass('home--dropping');
    });

    it('ends the highlight when the desktop reports a drop, even one that is refused', async () => {
      const http = fakeHttp({
        'POST /api/open': { status: 404, payload: { error: 'gone' } },
        'GET /api/state': ok(appState()),
      });

      const { container, host } = renderApp(<HomePage />, {
        state: appState(), http, desktop: {},
      });

      fireEvent.dragEnter(container.querySelector('.welcome__logo')!);
      expect(homeElement(container)).toHaveClass('home--dropping');
      host.reviewerDropped?.('/books/gone');
      await waitFor(() => expect(homeElement(container)).not.toHaveClass('home--dropping'));
      expect(await screen.findByText('gone')).toBeInTheDocument();
    });

    it('ends the highlight when it is dropped', () => {
      const { container } = renderApp(<HomePage />, { state: appState() });
      fireEvent.dragEnter(container.querySelector('.welcome__logo')!);
      fireEvent.dragEnter(container.querySelector('.welcome__name')!);
      fireEvent.drop(container.querySelector('.welcome__name')!);
      expect(homeElement(container)).not.toHaveClass('home--dropping');
    });
  });

  describe('while a folder opens', () => {
    it('shows nothing about opening while no folder is opening', () => {
      renderApp(<HomePage />, { state: appStateWithRecent() });
      expect(screen.queryByText('Opening…')).not.toBeInTheDocument();
    });

    it('shows that it is opening until the server answers', async () => {
      const answer = deferred<RawAnswer>();
      const http = fakeHttp({ 'POST /api/open': () => answer.promise });
      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });
      await user.click(recentOpen(0));
      const opening = await screen.findByText('Opening…');
      expect(opening.closest('[role="status"]')).toHaveClass('welcome__busy');
      expect(opening.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      answer.resolve(ok(appState({ folder: '/books/1946' })));
      await waitFor(() => expect(screen.queryByText('Opening…')).not.toBeInTheDocument());
    });

    it('shows why the server refused', async () => {
      const http = fakeHttp({
        'POST /api/open': { status: 404, payload: { error: 'That folder no longer exists.' } },
        'GET /api/state': ok(appStateWithRecent()),
      });

      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });
      await user.click(recentOpen(0));
      expect(await screen.findByText('That folder no longer exists.')).toBeInTheDocument();
    });

    it('shows no error box when there is no error', () => {
      const { container } = renderApp(<HomePage />, { state: appState() });
      expect(container.querySelector('.welcome__error')).toHaveAttribute('hidden');
    });
  });

  describe('the foot', () => {
    it('shows the version of the app and of the spec', () => {
      renderApp(<HomePage />, { state: appState() });
      expect(screen.getByText('Version 1.2.3 · spec 1.0')).toBeInTheDocument();
    });

    it('has the settings button with its tip', () => {
      renderApp(<HomePage />, { state: appState() });

      expect(tipOf(screen.getByRole('button', { name: 'Settings' })))
        .toBe('Theme, language and repositories');
    });

    it('speaks the language of the settings', () => {
      renderApp(<HomePage />, { state: appState({ language: 'uk' }) });
      expect(screen.getByText('Нещодавні')).toBeInTheDocument();
    });
  });
});
