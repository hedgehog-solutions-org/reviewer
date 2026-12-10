import {
  afterEach, describe, expect, it, vi,
} from 'vitest';

const loadModKey = async (platform: string) => {
  vi.resetModules();
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);

  return (await import('@platform/mod-key')).default;
};

const press = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

describe('ModKey', () => {
  afterEach(() => vi.restoreAllMocks());

  it('on a Mac the shortcut key is Command alone, written with its symbol', async () => {
    const ModKey = await loadModKey('MacIntel');
    expect(ModKey.held(press({ metaKey: true }))).toBe(true);
    expect(ModKey.held(press({ ctrlKey: true }))).toBe(false);
    expect(ModKey.held(press({ metaKey: true, ctrlKey: true }))).toBe(false);
    expect(ModKey.label('K')).toBe('⌘K');
  });

  it('elsewhere the shortcut key is Ctrl alone, written as Ctrl+', async () => {
    const ModKey = await loadModKey('Linux x86_64');
    expect(ModKey.held(press({ ctrlKey: true }))).toBe(true);
    expect(ModKey.held(press({ metaKey: true }))).toBe(false);
    expect(ModKey.label('K')).toBe('Ctrl+K');
  });

  it('the shortcut key is its own with Shift or without, and never with Alt', async () => {
    const ModKey = await loadModKey('Linux x86_64');
    expect(ModKey.own(press({ ctrlKey: true }))).toBe(true);
    expect(ModKey.own(press({ ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(ModKey.own(press({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(ModKey.own(press({ metaKey: true }))).toBe(false);
  });

  it('a shortcut held with Alt or Shift is not the app shortcut', async () => {
    const ModKey = await loadModKey('Linux x86_64');
    expect(ModKey.held(press({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(ModKey.held(press({ ctrlKey: true, shiftKey: true }))).toBe(false);
  });
});
