// The app window around the page (src/reviewer/interfaces/desktop). In a browser there is
// none: every call here is then a no-op, and `isDesktop` tells the screens so.

export enum WindowMode {
  Home = 'home',
  Review = 'review',
}

// What the window offers the page, as window.pywebview.api.
interface WindowApi {
  pick_folder(): Promise<string | null>;
  set_mode(mode: WindowMode): Promise<void>;
  close_pending(): Promise<void>;
  close_now(): Promise<void>;
}

declare global {
  interface Window {
    pywebview?: { api?: WindowApi };
    // Called by the window: its close button was pressed, or a folder was dropped on it.
    reviewerRequestClose?: () => Promise<void>;
    reviewerDropped?: (path: string) => void;
  }
}

export class DesktopBridge {
  // `host` is the page's window, which the app window fills in.
  constructor(private readonly host: Window = window) {}

  private get api(): WindowApi | null {
    return this.host.pywebview?.api ?? null;
  }

  get isDesktop(): boolean {
    return Boolean(this.api);
  }

  // The system's folder dialog: the chosen path, or null.
  async pickFolder(): Promise<string | null> {
    return this.isDesktop ? (this.api?.pick_folder() ?? null) : null;
  }

  // The window is small for the home screen and large for reviewing.
  setWindowMode(mode: WindowMode): void {
    if (this.isDesktop) this.api?.set_mode(mode).catch(() => {});
  }

  // The window asks the page before it closes. `mayClose` says whether it may; the window
  // is told at once that the page heard (it closes a page that stays silent), then waits
  // as long as `mayClose` takes.
  onCloseRequest(mayClose: () => Promise<boolean>): void {
    this.host.reviewerRequestClose = async () => {
      this.api?.close_pending().catch(() => {});
      if (await mayClose()) await this.api?.close_now();
    };
  }

  // A folder dragged from the file manager onto the window. The app tells its path: a
  // page is not given the paths of what is dropped on it.
  onFolderDropped(open: (path: string) => void): void {
    this.host.reviewerDropped = open;
  }
}
