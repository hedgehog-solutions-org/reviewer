import { renderHook } from '@testing-library/preact';
import type { RenderableProps } from 'preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { ServicesProvider, useServices } from '@contexts/services';
import { appState } from '../../support/app-state';
import fakeHttp, { ok } from '../../support/fake-http';

describe('<ServicesProvider>', () => {
  it('every service asks the server through the one http client given', async () => {
    const http = fakeHttp({ 'GET /api/state': ok(appState()), 'GET /api/repositories': ok({ repositories: [] }) });

    const Wrapper = ({ children }: RenderableProps<unknown>) => (
      <ServicesProvider http={http}>{children}</ServicesProvider>
    );

    const { result } = renderHook(() => useServices(), { wrapper: Wrapper });
    await result.current.app.get();
    await result.current.repositories.getAll();
    expect(http.calls.map((call) => call.path)).toEqual(['/api/state', '/api/repositories']);
  });

  it('the services stay the same across renders, so nothing built on them is built again', () => {
    const Wrapper = ({ children }: RenderableProps<unknown>) => (
      <ServicesProvider>{children}</ServicesProvider>
    );

    const { result, rerender } = renderHook(() => useServices(), { wrapper: Wrapper });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it('asking for the services outside the provider is an error that says so', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useServices())).toThrow(/ServicesProvider/);
    vi.restoreAllMocks();
  });
});
