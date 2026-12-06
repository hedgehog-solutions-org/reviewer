import { type ComponentChildren, createContext } from 'preact';
import {
  useCallback, useContext, useMemo, useState,
} from 'preact/hooks';
import { useTimer } from '@hooks/use-timer';

const SHOWN_FOR = 6000;

export interface NoticeText {
  readonly message: string;
  readonly isError: boolean;
}

export interface Notice {
  readonly notice: NoticeText | null;
  show(message: string, isError?: boolean): void;
  hide(): void;
}

const NoticeContext = createContext<Notice | null>(null);

export const NoticeProvider = ({ children }: { children: ComponentChildren }) => {
  const [notice, setNotice] = useState<NoticeText | null>(null);
  const timer = useTimer();

  const hide = useCallback(() => {
    timer.clear();
    setNotice(null);
  }, [timer]);

  const show = useCallback((message: string, isError = false) => {
    setNotice({ message, isError });
    timer.set(SHOWN_FOR, () => setNotice(null));
  }, [timer]);

  const value = useMemo(() => ({ notice, show, hide }), [notice, show, hide]);

  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>;
};

export const useNotice = (): Notice => {
  const value = useContext(NoticeContext);

  if (!value) {
    throw new Error('useNotice needs a NoticeProvider above it');
  }

  return value;
};
