import type { AppState, SettingsChange } from '@domain/app';

const withSettings = (state: AppState, change: SettingsChange): AppState => ({
  ...state,
  theme: change.theme ?? state.theme,
  language: change.language ?? state.language,
  split: change.split ?? state.split,
});

export default withSettings;
