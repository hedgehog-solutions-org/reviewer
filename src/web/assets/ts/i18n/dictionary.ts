// The shape of one language's strings.

export enum Language {
  English = 'en',
  Ukrainian = 'uk',
}

export interface Dictionary {
  readonly [key: string]: string | readonly string[] | Readonly<Record<string, string>>;
  // A counted noun's forms: two in English, three in Ukrainian.
  readonly issue: readonly string[];
  // A record's type as the spec names it, in this language.
  readonly types: Readonly<Record<string, string>>;
  // What the server says (always English), word for word, and how to say it here.
  readonly server: Readonly<Record<string, string>>;
}
