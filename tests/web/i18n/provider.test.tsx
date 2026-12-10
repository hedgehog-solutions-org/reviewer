import { render, renderHook } from '@testing-library/preact';
import type { RenderableProps } from 'preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';

import { Language } from '@i18n/dictionary';
import { I18nProvider, useTranslator } from '@i18n/provider';
import { Translator } from '@i18n/translator';
import { t } from '../support/words';
import { getElement } from '../support/elements';

const UKRAINIAN = Translator.dictionaries[Language.Ukrainian];

const Greeting = () => <p className="probe__greeting">{useTranslator().t('theme')}</p>;
const greeting = () => getElement('.probe__greeting').textContent;

const wrapperFor = (language: string) => {
  const Wrapper = ({ children }: RenderableProps<unknown>) => (
    <I18nProvider language={language}>{children}</I18nProvider>
  );

  return Wrapper;
};

describe('<I18nProvider>', () => {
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
    expect(greeting()).toBe(t('theme'));
    rerender(<I18nProvider language="uk"><Greeting /></I18nProvider>);
    expect(greeting()).toBe(UKRAINIAN.theme);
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
