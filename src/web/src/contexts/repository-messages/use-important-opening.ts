import { useEffect } from 'preact/hooks';
import type { RepositoryMessage } from '@typings/repository-messages';
import dialogStack from '@hooks/dialog-stack';
import isTyping from '@platform/typing-place';
import { hasUnseenImportant } from '@models/repository-messages/message-rows';

const QUIET_CHECK_MS = 500;

// WHY: never over another dialog, and never while the person types: it waits for a quiet moment.
const openWhenQuiet = (open: () => void): boolean => !isTyping() && dialogStack.openIfFree(open);

const useImportantOpening = (
  messages: readonly RepositoryMessage[],
  opened: boolean,
  open: () => void,
): void => {
  const waiting = hasUnseenImportant(messages);

  useEffect(() => {
    if (!waiting || opened) {
      return undefined;
    }

    if (openWhenQuiet(open)) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      if (openWhenQuiet(open)) {
        window.clearInterval(timer);
      }
    }, QUIET_CHECK_MS);

    return () => window.clearInterval(timer);
  }, [waiting, opened, open]);
};

export default useImportantOpening;
