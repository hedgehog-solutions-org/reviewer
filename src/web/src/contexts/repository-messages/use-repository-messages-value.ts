import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type { RepositoryMessage, SeenMessages } from '@typings/repository-messages';
import type { RepositoryMessages } from '@typings/repository-messages-context';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import {
  countUnseen, keepSeen, messageRows, toSeenMessages, unseenKeys,
} from '@models/repository-messages/message-rows';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import useImportantOpening from './use-important-opening';

const NONE_FRESH: ReadonlySet<string> = new Set();

const useRepositoryMessagesValue = (): RepositoryMessages => {
  const { repositoryMessages } = useServices();
  const i18n = useTranslator();
  const [messages, setMessages] = useState<readonly RepositoryMessage[]>([]);
  const [opened, setOpened] = useState(false);
  const [fresh, setFresh] = useState(NONE_FRESH);
  const aliveRef = useAliveRef();
  const { run: read } = useRequest(() => repositoryMessages.getAll());
  const { run: send } = useRequest((seen: SeenMessages) => repositoryMessages.markSeen(seen));

  const messagesRef = useRef(messages);
  const seenHereRef = useRef(new Set<string>());
  const askedRef = useRef(0);
  const appliedRef = useRef(0);

  useLayoutEffect(() => {
    messagesRef.current = messages;
  });

  const refresh = useCallback(async () => {
    askedRef.current += 1;
    const { current: mine } = askedRef;
    const answer = await read();

    // WHY: an answer older than one already shown never replaces it.
    if (!aliveRef.current || !answer?.ok || mine < appliedRef.current) {
      return;
    }

    appliedRef.current = mine;
    setMessages(keepSeen(answer.data.messages, seenHereRef.current));
  }, [read, aliveRef]);

  const open = useCallback(() => {
    const { current } = messagesRef;
    const unseen = unseenKeys(current);
    setFresh(unseen);
    setOpened(true);

    if (unseen.size === 0) {
      return;
    }

    unseen.forEach((key) => seenHereRef.current.add(key));
    setMessages(keepSeen(current, seenHereRef.current));
    send(toSeenMessages(current)).catch(reportBug);
  }, [send]);

  const close = useCallback(() => setOpened(false), []);

  useEffect(() => {
    refresh().catch(reportBug);
  }, [refresh]);

  useImportantOpening(messages, opened, open);

  return useMemo(() => ({
    rows: messageRows(messages, fresh, i18n),
    unseen: countUnseen(messages),
    opened,
    open,
    close,
    refresh,
  }), [messages, fresh, i18n, opened, open, close, refresh]);
};

export default useRepositoryMessagesValue;
