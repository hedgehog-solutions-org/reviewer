class ModKey {
  private static readonly MAC = /Mac|iPhone|iPad/.test(navigator.platform);

  static readonly ESCAPE_CAP = ModKey.MAC ? 'esc' : 'Esc';

  static own(event: KeyboardEvent): boolean {
    const own = ModKey.MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;

    return own && !event.altKey;
  }

  static held(event: KeyboardEvent): boolean {
    return ModKey.own(event) && !event.shiftKey;
  }

  static label(key: string): string {
    return ModKey.MAC ? `⌘${key}` : `Ctrl+${key}`;
  }

  static caps(key: string): readonly string[] {
    return ModKey.MAC ? ['⌘', key] : ['Ctrl', key];
  }

  static ctrlAltCaps(key: string): readonly string[] {
    return ModKey.MAC ? ['⌃', '⌥', key] : ['Ctrl', 'Alt', key];
  }
}

export default ModKey;
