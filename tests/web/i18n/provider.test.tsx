import { render, renderHook, screen } from '@testing-library/preact';
import type { RenderableProps } from 'preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';

import { I18nProvider, useTranslator } from '@i18n/provider';

const Greeting = () => <p>{useTranslator().t('theme')}</p>;

const wrapperFor = (language: string) => {
  const Wrapper = ({ children }: RenderableProps<unknown>) => (
    <I18nProvider language={language}>{children}</I18nProvider>
  );

  return Wrapper;
};

describe('I18nProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = '';
  });

  it('a language not chosen follows the system', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('uk-UA');
    const { result } = renderHook(() => useTranslator(), { wrapper: wrapperFor('') });
    expect(result.current.language).toBe('uk');
    expect(document.documentElement.lang).toBe('uk');
  });

  it('the page is marked with the language it speaks', () => {
    render(<I18nProvider language="uk"><Greeting /></I18nProvider>);
    expect(document.documentElement.lang).toBe('uk');
  });

  it('changing the language re-renders what was translated', () => {
    const { rerender } = render(<I18nProvider language="en"><Greeting /></I18nProvider>);
    expect(screen.getByText('Theme')).toBeTruthy();
    rerender(<I18nProvider language="uk"><Greeting /></I18nProvider>);
    expect(screen.getByText('Тема')).toBeTruthy();
    expect(document.documentElement.lang).toBe('uk');
  });

  it('the same language keeps the same translator', () => {
    const { result, rerender } = renderHook(() => useTranslator(), { wrapper: wrapperFor('en') });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it('asking for the translator outside the provider is an error that says so', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useTranslator())).toThrow(/I18nProvider/);
  });
});
