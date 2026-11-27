// Reviewer's page: builds it, starts it, and moves between the home screen and the review
// screen.
//   core/      DOM helpers, the app's state from the server
//   api/       the server's endpoints and what they send
//   platform/  the desktop window around the page (nothing in a browser)
//   domain/    the transcript and its doubt marks, no DOM
//   i18n/      the interface's languages
//   screens/   one folder per screen
import type { AppState } from './api/types.js';
import ReviewerApi from './api/reviewer-api.js';
import AppStateStore from './core/app-state.js';
import { Translator } from './i18n/translator.js';
import { DesktopBridge, WindowMode } from './platform/desktop-bridge.js';
import { HomeScreen } from './screens/home/home-screen.js';
import ReviewScreen from './screens/review/review-screen.js';

class ReviewerApp {
  private static readonly TITLE = 'Reviewer';

  private readonly api = new ReviewerApi();

  private readonly app = new AppStateStore();

  private readonly i18n = new Translator();

  private readonly desktop = new DesktopBridge();

  private readonly home = new HomeScreen(this.api, this.app, this.desktop, this.i18n);

  private readonly review = new ReviewScreen(this.api, this.i18n);

  async start(): Promise<void> {
    this.home.bind((path) => this.openFolder(path));
    this.review.bind(() => {
      this.backToFolders().catch(() => {});
    });
    this.desktop.onFolderDropped((path) => {
      this.home.endDrop();
      if (this.home.shown && path) this.openFolder(path).catch(() => {});
    });
    this.desktop.onCloseRequest(() => this.review.canLeave());

    const answer = await this.api.state();
    const state = answer.data;
    this.i18n.setLanguage(state.language);
    if (state.folder) await this.showReview(state);
    else this.showHome(state);
  }

  private showHome(state: AppState): void {
    this.app.set(state);
    this.home.show();
    document.title = ReviewerApp.TITLE;
    this.desktop.setWindowMode(WindowMode.Home);
  }

  private async showReview(state: AppState): Promise<void> {
    this.app.set(state);
    this.home.hide();
    document.title = `${state.name ?? ''} — ${ReviewerApp.TITLE}`;
    this.desktop.setWindowMode(WindowMode.Review);
    await this.review.enter(state);
  }

  private async openFolder(path: string): Promise<void> {
    const { home } = this;
    home.showError('');
    home.setBusy(true);
    try {
      const answer = await this.api.openFolder(path);
      if (answer.ok) {
        await this.showReview(answer.data);
        return;
      }
      home.showError(home.openRefusal(answer));
      const fresh = await this.api.state();
      if (fresh.ok) home.renderRecent(this.app.set(fresh.data).recent);
    } catch {
      home.showError(this.i18n.t('notResponding'));
    } finally {
      home.setBusy(false);
    }
  }

  private async backToFolders(): Promise<void> {
    if (!await this.review.canLeave()) return;
    const answer = await this.api.closeFolder();
    this.review.leave();
    this.home.showError('');
    this.showHome(answer.data);
  }
}

new ReviewerApp().start().catch((error: unknown) => {
  // The page cannot start without the server: there is nothing else to show.
  console.error(error); // eslint-disable-line no-console
});
