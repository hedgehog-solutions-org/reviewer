// The server's last answer about the app. Every /api/state-shaped reply replaces it.
import type { AppState } from '../api/types.js';

export default class AppStateStore {
  private current: AppState | null = null;

  get state(): AppState {
    if (!this.current) throw new Error('the app state is not loaded yet');
    return this.current;
  }

  set(state: AppState): AppState {
    this.current = state;
    return state;
  }
}
