import type { ComponentChildren } from 'preact';
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import Log from '@components/icons/log';
import Pull from '@components/icons/pull';
import Push from '@components/icons/push';
import Spinner from '@components/spinner';
import { useBookLogOpen } from '@contexts/book-log';
import { SyncAction } from '@contexts/sync';
import ModKey from '@platform/mod-key';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import type { RepositoryBarState } from '../../hooks/use-repository-bar';
import type RepositoryBarModel from '../../models/repository-bar-model';
import DiscussionButton from './discussion-button';

interface ButtonProps {
  readonly kind: string;
  readonly shown: boolean;
  readonly enabled: boolean;
  readonly said?: string | undefined;
  readonly title?: string | undefined;
  readonly modifiers?: Readonly<Record<string, boolean>>;
  readonly children: ComponentChildren;
  onPress?(button: HTMLButtonElement): void;
}

const BarButton = ({
  kind, shown, enabled, said, title = said, modifiers = {}, children, onPress,
}: ButtonProps) => {
  const on = Object.keys(modifiers).filter((name) => modifiers[name]);

  const className = ['repository-bar__button', `repository-bar__button--${kind}`]
    .concat(on.map((name) => `repository-bar__button--${name}`)).join(' ');

  return (
    <button
      className={className}
      type="button"
      hidden={!shown}
      disabled={!enabled}
      aria-label={said}
      {...tip(title)}
      // WHY: the value being edited keeps the focus: the action saves it first.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => onPress?.(event.currentTarget)}
    >
      {children}
    </button>
  );
};

interface Props {
  readonly model: RepositoryBarModel;
  readonly bar: Omit<RepositoryBarState, 'model'>;
}

const Actions = ({ model, bar }: Props) => {
  const {
    acting, pull, push, signIn, publish, keepLocal,
  } = bar;

  const i18n = useTranslator();
  const openLog = useBookLogOpen();
  const pressedRef = useRef<HTMLButtonElement | null>(null);
  const actingRef = useRef(acting);

  useLayoutEffect(() => {
    const ended = actingRef.current !== null && acting === null;
    actingRef.current = acting;
    const pressed = pressedRef.current;

    if (!ended || !pressed) {
      return;
    }

    pressedRef.current = null;
    const active = pressed.ownerDocument.activeElement;
    const nowhere = active === pressed.ownerDocument.body || active === pressed;

    // WHY: a button pressed by a key loses the focus while it waits, and has it back after.
    if (nowhere && !pressed.disabled) {
      pressed.focus({ preventScroll: true });
    }
  }, [acting]);

  const press = useCallback((button: HTMLButtonElement, run: () => void) => {
    pressedRef.current = button.ownerDocument.activeElement === button ? button : null;
    run();
  }, []);

  const idle = acting === null;
  const pulling = acting === SyncAction.Pull;
  const pushing = acting === SyncAction.Push;
  const keeping = acting === SyncAction.KeepLocal;

  return (
    <>
      <DiscussionButton shown={model.showDiscussion} />
      <BarButton
        kind="icon"
        modifiers={{ log: true }}
        shown={model.showLog}
        enabled
        said={i18n.t('logOpenTitle')}
        onPress={openLog}
      >
        <Log className="repository-bar__icon" />
      </BarButton>
      <BarButton
        kind="icon"
        modifiers={{ pull: true, busy: pulling, ready: model.pullReady }}
        shown={model.showPull}
        enabled={idle && model.pullEnabled}
        said={pulling ? i18n.t('pulling') : `${i18n.t('pullTitle')} (${ModKey.label('P')})`}
        onPress={(button) => press(button, pull)}
      >
        {pulling && <Spinner className="repository-bar__spinner" />}
        <Pull className="repository-bar__icon" />
      </BarButton>
      <BarButton
        kind="icon"
        modifiers={{
          push: true, busy: pushing, ready: model.pushReady, conflict: model.pushConflicted,
        }}
        shown={model.showPush}
        enabled={idle && model.pushEnabled}
        said={pushing ? i18n.t('pushing') : `${model.pushTitle} (${ModKey.label('K')})`}
        onPress={(button) => press(button, push)}
      >
        {pushing && <Spinner className="repository-bar__spinner" />}
        <Push className="repository-bar__icon" />
      </BarButton>
      <BarButton
        kind="publish"
        shown={model.showPublish}
        enabled={idle}
        title={i18n.t('publishTitle')}
        onPress={(button) => press(button, publish)}
      >
        {i18n.t('publish')}
      </BarButton>
      <BarButton kind="sign-in" shown={model.offerSignIn} enabled={idle} onPress={(button) => press(button, signIn)}>
        {i18n.t('repositorySignIn')}
      </BarButton>
      <BarButton
        kind="keep"
        modifiers={{ busy: keeping }}
        shown={model.offerKeepLocal}
        enabled={idle}
        title={i18n.t('keepLocalTitle')}
        onPress={(button) => press(button, keepLocal)}
      >
        {keeping && <Spinner inline />}
        {i18n.t(keeping ? 'keepingLocal' : 'keepLocal')}
      </BarButton>
    </>
  );
};

export default Actions;
