class ModKey {
  private static readonly MAC = /Mac|iPhone|iPad/.test(navigator.platform);

  static held(event: KeyboardEvent): boolean {
    const own = ModKey.MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;

    return own && !event.altKey && !event.shiftKey;
  }

  static label(key: string): string {
    return ModKey.MAC ? `⌘${key}` : `Ctrl+${key}`;
  }
}

export default ModKey;
