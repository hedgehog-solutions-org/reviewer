export enum WindowMode {
  Home = 'home',
  Review = 'review',
}

export interface WindowApi {
  pick_folder(): Promise<string | null>;
  set_mode(mode: WindowMode): Promise<void>;
  close_pending(): Promise<void>;
  close_now(): Promise<void>;
  open_url(url: string): Promise<void>;
  restart(): Promise<boolean>;
}

declare global {
  interface Window {
    pywebview?: { api?: WindowApi };
    reviewerRequestClose?: () => Promise<void>;
    reviewerDropped?: (path: string) => void;
  }
}

export class DesktopBridge {
  constructor(private readonly host: Window = window) {}

  private get api(): WindowApi | null {
    return this.host.pywebview?.api ?? null;
  }

  get isDesktop(): boolean {
    return Boolean(this.api);
  }

  async pickFolder(): Promise<string | null> {
    return this.isDesktop ? (this.api?.pick_folder() ?? null) : null;
  }

  setWindowMode(mode: WindowMode): void {
    if (this.isDesktop) {
      this.api?.set_mode(mode).catch(() => {});
    }
  }

  openExternal(url: string): void {
    if (this.isDesktop) {
      this.api?.open_url(url).catch(() => {});

      return;
    }

    this.host.open(url, '_blank', 'noopener');
  }

  async restart(): Promise<boolean> {
    if (!this.isDesktop) {
      return false;
    }

    try {
      return await this.api?.restart() === true;
    } catch {
      return false;
    }
  }

  onCloseRequest(mayClose: () => Promise<boolean>): void {
    this.host.reviewerRequestClose = async () => {
      this.api?.close_pending().catch(() => {});

      if (await mayClose()) {
        await this.api?.close_now();
      }
    };
  }

  onFolderDropped(open: (path: string) => void): void {
    this.host.reviewerDropped = open;
  }
}
