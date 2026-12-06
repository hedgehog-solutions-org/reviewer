import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import copyText from '@platform/clipboard';

const withClipboard = (writeText: ((text: string) => Promise<void>) | undefined) => {
  Object.defineProperty(navigator, 'clipboard', {
    value: writeText && { writeText }, configurable: true,
  });
};

describe('copyText', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    withClipboard(undefined);
    delete (document as { execCommand?: unknown }).execCommand;
  });

  it('puts the text on the clipboard of the page and says so', async () => {
    const writeText = vi.fn(async () => {});
    withClipboard(writeText);
    expect(await copyText('o@example.org')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('o@example.org');
  });

  it('where the page may not use the clipboard, a hidden field and the copy command stand in', async () => {
    withClipboard(async () => {
      throw new Error('refused');
    });

    let copied = '';

    document.execCommand = vi.fn(() => {
      copied = document.querySelector('textarea')?.value ?? '';

      return true;
    });

    expect(await copyText('o@example.org')).toBe(true);
    expect(copied).toBe('o@example.org');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('a refusal of both is quiet and says it was not copied', async () => {
    withClipboard(async () => {
      throw new Error('refused');
    });

    document.execCommand = vi.fn(() => false);
    expect(await copyText('o@example.org')).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('a copy command that throws is quiet too', async () => {
    withClipboard(undefined);

    document.execCommand = vi.fn(() => {
      throw new Error('gone');
    });

    expect(await copyText('o@example.org')).toBe(false);
  });
});
