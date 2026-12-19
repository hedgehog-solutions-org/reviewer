import type { AppState, SettingsChange } from '@typings/app';

const withSettings = (state: AppState, change: SettingsChange): AppState => ({
  ...state,
  theme: change.theme ?? state.theme,
  language: change.language ?? state.language,
  split: change.split ?? state.split,
  identity: change.identity ?? state.identity,
});

export default withSettings;
