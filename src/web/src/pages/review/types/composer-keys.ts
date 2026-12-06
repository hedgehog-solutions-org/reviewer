export interface ComposerKeys {
  key(event: KeyboardEvent): boolean;
  escape(): boolean;
}

export type ComposerRegistry = Set<ComposerKeys>;
