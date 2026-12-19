import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type { RepositoryMessage, SeenMessages } from '@typings/repository-messages';
import type { RepositoryMessages } from '@typings/repository-messages-context';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import {
  countUnseen, keepSeen, messageRows, toSeenMessages, unseenImportant, unseenKeys,
} from '@models/repository-messages/message-rows';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import useImportantOpening from './use-important-opening';

const NONE_FRESH: ReadonlySet<string> = new Set();
const NO_ALERTS: readonly RepositoryMessage[] = [];

const useRepositoryMessagesValue = (): RepositoryMessages => {
  const { repositoryMessages } = useServices();
  const i18n = useTranslator();
  const [messages, setMessages] = useState<readonly RepositoryMessage[]>([]);
  const [opened, setOpened] = useState(false);
  const [fresh, setFresh] = useState(NONE_FRESH);
  // WHY: the important ones not seen yet, shown over the whole page until the person takes note.
  const [alerting, setAlerting] = useState(NO_ALERTS);
  const aliveRef = useAliveRef();
  const { run: read } = useRequest(() => repositoryMessages.getAll());
  const { run: send } = useRequest((seen: SeenMessages) => repositoryMessages.markSeen(seen));

  const messagesRef = useRef(messages);
  const seenHereRef = useRef(new Set<string>());
  const alertingRef = useRef(NO_ALERTS);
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

  const seeAll = useCallback((shown: readonly RepositoryMessage[]) => {
    const unseen = unseenKeys(shown);

    if (unseen.size === 0) {
      return;
    }

    unseen.forEach((key) => seenHereRef.current.add(key));
    setMessages(keepSeen(messagesRef.current, seenHereRef.current));
    send(toSeenMessages(shown)).catch(reportBug);
  }, [send]);

  const open = useCallback(() => {
    const { current } = messagesRef;
    setFresh(unseenKeys(current));
    setOpened(true);
    seeAll(current);
  }, [seeAll]);

  const close = useCallback(() => setOpened(false), []);

  const alert = useCallback(() => {
    alertingRef.current = unseenImportant(messagesRef.current);
    setAlerting(alertingRef.current);
  }, []);

  const acknowledge = useCallback(() => {
    seeAll(alertingRef.current);
    alertingRef.current = NO_ALERTS;
    setAlerting(NO_ALERTS);
  }, [seeAll]);

  useEffect(() => {
    refresh().catch(reportBug);
  }, [refresh]);

  useImportantOpening(messages, opened || alerting.length > 0, alert);

  return useMemo(() => ({
    rows: messageRows(messages, fresh, i18n),
    unseen: countUnseen(messages),
    opened,
    alerts: messageRows(alerting, NONE_FRESH, i18n),
    open,
    close,
    acknowledge,
    refresh,
  }), [messages, fresh, alerting, i18n, opened, open, close, acknowledge, refresh]);
};

export default useRepositoryMessagesValue;
