import { describe, expect, it } from 'vitest';
import PushMessage from '@models/commit/push-message';

describe('PushMessage', () => {
  it('is sent as it was written, without the white space around it', () => {
    expect(PushMessage.sent('  Read again.\nSecond line.  ')).toBe('Read again.\nSecond line.');
  });

  it('is not sent where nothing but white space was written', () => {
    expect(PushMessage.sent('')).toBeUndefined();
    expect(PushMessage.sent(' \n\t ')).toBeUndefined();
  });

  it('is at most 500 characters', () => {
    expect(PushMessage.MOST).toBe(500);
  });
});
