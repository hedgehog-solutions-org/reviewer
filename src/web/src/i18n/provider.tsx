import { type ComponentChildren, createContext } from 'preact';
import { useContext, useEffect, useMemo } from 'preact/hooks';

import type { Translator } from './translator';
import translatorFor from './translator-for';

const TranslatorContext = createContext<Translator | null>(null);

interface Props {
  language: string;
  children: ComponentChildren;
}

export const I18nProvider = ({ language, children }: Props) => {
  const translator = useMemo(() => translatorFor(language), [language]);

  useEffect(() => {
    document.documentElement.lang = translator.language;
  }, [translator]);

  return <TranslatorContext.Provider value={translator}>{children}</TranslatorContext.Provider>;
};

export const useTranslator = (): Translator => {
  const translator = useContext(TranslatorContext);

  if (!translator) {
    throw new Error('useTranslator needs an I18nProvider above it');
  }

  return translator;
};
