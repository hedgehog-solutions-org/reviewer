// The home screen: open a folder, the recent folders, the theme and the language.
import type { Answer } from '../../api/answer.js';
import type ReviewerApi from '../../api/reviewer-api.js';
import { type AppState, type RecentFolder, Theme } from '../../api/types.js';
import type AppStateStore from '../../core/app-state.js';
import Dom from '../../core/dom.js';
import Enums from '../../core/enums.js';
import type { Translator } from '../../i18n/translator.js';
import type { DesktopBridge } from '../../platform/desktop-bridge.js';

export type FolderOpener = (path: string) => Promise<void>;

export class HomeScreen {
  private readonly els = {
    screen: Dom.find('.home'),
    sidebar: Dom.find('.recent'),
    recent: Dom.find('.recent__list'),
    open: Dom.find<HTMLButtonElement>('.welcome__open'),
    dropHint: Dom.find('.welcome__drop-hint'),
    busy: Dom.find('.welcome__opening'),
    error: Dom.find('.welcome__error'),
    version: Dom.find('.home-foot__version'),
    theme: Dom.find<HTMLSelectElement>('.home-foot__select--theme'),
    language: Dom.find<HTMLSelectElement>('.home-foot__select--language'),
  };

  // Folders dragged in: dragenter and dragleave fire for every element the pointer crosses.
  private dragDepth = 0;

  private openFolder: FolderOpener | null = null;

  constructor(
    private readonly api: ReviewerApi,
    private readonly app: AppStateStore,
    private readonly desktop: DesktopBridge,
    private readonly i18n: Translator,
  ) {}

  get shown(): boolean {
    return !this.els.screen.hidden;
  }

  // `openFolder` opens a folder, from the dialog, the recent list or a drop.
  bind(openFolder: FolderOpener): void {
    const { els } = this;
    this.openFolder = openFolder;
    els.open.addEventListener('click', () => {
      this.pickFolder().catch(() => {});
    });
    els.screen.addEventListener('dragenter', () => {
      this.dragDepth += 1;
      this.setDropping(true);
    });
    els.screen.addEventListener('dragleave', () => {
      this.dragDepth -= 1;
      if (this.dragDepth <= 0) this.endDrop();
    });
    els.screen.addEventListener('drop', () => this.endDrop());
    els.theme.addEventListener('change', () => {
      this.changeTheme().catch(() => {});
    });
    els.language.addEventListener('change', () => {
      this.changeLanguage().catch(() => {});
    });
  }

  show(): void {
    this.els.screen.hidden = false;
    this.render();
  }

  hide(): void {
    this.els.screen.hidden = true;
  }

  showError(message: string): void {
    this.els.error.textContent = message;
    this.els.error.hidden = !message;
  }

  setBusy(busy: boolean): void {
    this.els.busy.hidden = !busy;
  }

  // The server's refusal to open a folder, in the page's language.
  openRefusal(answer: Answer<AppState>): string {
    const error = answer.refusal?.error;
    return error ? this.i18n.server(error) : this.i18n.t('openFailed', { status: answer.status });
  }

  renderRecent(recent: readonly RecentFolder[]): void {
    this.els.sidebar.hidden = recent.length === 0;
    this.els.recent.replaceChildren(...recent.map((folder) => this.recentItem(folder)));
  }

  endDrop(): void {
    this.dragDepth = 0;
    this.setDropping(false);
  }

  private setDropping(dropping: boolean): void {
    this.els.screen.classList.toggle('home--dropping', dropping);
  }

  private render(): void {
    const { els, i18n } = this;
    const { state } = this.app;
    els.theme.value = state.theme;
    Object.values(Theme).forEach((theme) => {
      Dom.find(`.home-foot__icon--${theme}`).toggleAttribute('hidden', theme !== state.theme);
    });
    els.language.value = i18n.language;
    els.version.textContent = i18n.t('version', { version: state.version, spec: state.spec });
    els.open.disabled = !state.desktop;
    els.open.title = state.desktop ? '' : i18n.t('openFolderBrowser');
    els.dropHint.hidden = !state.desktop;
    this.renderRecent(state.recent);
  }

  private recentItem(folder: RecentFolder): HTMLLIElement {
    const item = Dom.make('li', 'recent__item');
    item.classList.toggle('recent__item--missing', !folder.exists);

    const open = Dom.make('button', 'recent__open');
    open.type = 'button';
    open.disabled = !folder.exists;
    open.title = folder.exists ? folder.path : this.i18n.t('recentMissing');
    // The path is cut from the left when it is too long; the mark keeps its slashes in place.
    open.append(
      Dom.make('span', 'recent__name', folder.name),
      Dom.make('span', 'recent__path', `‎${folder.path}`),
    );
    open.addEventListener('click', () => {
      this.openFolder?.(folder.path).catch(() => {});
    });

    const forget = Dom.make('button', 'recent__forget', '✕');
    forget.type = 'button';
    forget.title = this.i18n.t('recentForget');
    forget.addEventListener('click', () => {
      this.forget(folder.path).catch(() => {});
    });

    item.append(open, forget);
    return item;
  }

  private async forget(path: string): Promise<void> {
    const answer = await this.api.forgetRecent(path);
    if (answer.ok) this.renderRecent(this.app.set(answer.data).recent);
  }

  private async pickFolder(): Promise<void> {
    if (!this.desktop.isDesktop) return;
    const path = await this.desktop.pickFolder();
    if (path) await this.openFolder?.(path);
  }

  private async changeTheme(): Promise<void> {
    const theme = Enums.parse(Theme, this.els.theme.value) ?? Theme.System;
    this.app.state.theme = theme;
    document.documentElement.dataset.theme = theme;
    this.render();
    await this.api.saveSettings({ theme });
  }

  private async changeLanguage(): Promise<void> {
    this.i18n.setLanguage(this.els.language.value);
    this.showError('');
    this.render();
    await this.api.saveSettings({ language: this.els.language.value });
  }
}
