import { Translator } from './translator';

const translatorFor = (language: string): Translator => (
  new Translator(Translator.resolveLanguage(language, navigator.language))
);

export default translatorFor;
