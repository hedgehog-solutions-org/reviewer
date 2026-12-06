export enum Language {
  English = 'en',
  Ukrainian = 'uk',
}

export interface Dictionary {
  readonly [key: string]: string | readonly string[] | Readonly<Record<string, string>>;
  readonly issue: readonly string[];
  readonly types: Readonly<Record<string, string>>;
  readonly server: Readonly<Record<string, string>>;
}
